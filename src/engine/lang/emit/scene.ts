import type { Expr, PropMap, Stmt } from '../ast';
import type { SceneIR } from '@/engine/ir/types';
import { BUILTINS, BUILTIN_NAMES, CONSTS } from '@/engine/expr';
import type { ExprIR, NumExpr } from '@/engine/expr';
import { sceneSchema } from '@/engine/ir/schema';
import { lex } from '../lexer';
import { parseExprTokens } from '../parse/core';
import { CompileError } from '../errors';
import { applyRoles, roleColor, STANDARD_ROLES } from '@/engine/roles';
import type { Roles } from '@/engine/roles';
import { isPart } from '@/engine/circuit/parts';
import {
  CompileScope,
  Macros,
  suggest,
  cNum,
  asIR,
  lower,
  lowerShown,
  evalFstr,
  propStr,
  Attention,
  PaneLink,
  DECLARING,
  isClock,
} from './helpers';
import type { EmitCtx } from './ctx';
import { specOf, propsOf, spaceWords } from '../spec';
import { EMITTERS } from '../constructs';
import type { Emitter } from '../constructs';
import { CIRCUIT_NAME, checkCircuit } from '../constructs/circuit/check';

export function emit(
  stmts: Stmt[],
  seedMacros?: Macros,
  roles: Roles = STANDARD_ROLES,
  link: PaneLink = {}
): SceneIR {
  const ir: any = {
    version: 2,
    state: { ...link.shared },
    space: null,
    objects: [],
    controls: [],
    timeline: [],
  };
  const shared = Object.keys(link.shared ?? {});
  const macros: Macros = seedMacros ? new Map(seedMacros) : new Map();
  const morphs: { from: string; to: string; by: ExprIR; ln: number }[] = [];
  const cuts: { id: string; gas: string; x: number; show?: ExprIR; count?: ExprIR; ln: number }[] =
    [];
  const attention: Attention[] = link.attention ?? [];
  const derivedRefs: { name: string; ln: number }[] = [];
  const partLines = new Map<object, number>();
  const ctx: EmitCtx = {
    ir,
    roles,
    link,
    shared,
    macros,
    morphs,
    cuts,
    attention,
    derivedRefs,
    partLines,
    autoLabelId: 0,
    circuit: false,
    inPart: false,
    // vars bound by an enclosing `repeat` — valid runtime ids inside its body,
    // resolved by the renderer at expand time, not here
    repeatVars: [],
    checkRuntime,
    lowerR,
    lowerPairR,
    lowerTripleR,
    propLowerR,
    liveText,
    shownText,
    fits,
    bindTo,
    applyCommon,
    declare,
    run,
    emitStmt,
  };

  // runtime-bound expressions may only reference declared state (+ frame vars
  // like `x` in a curve). typos and use-before-declare become compile errors
  // here instead of silent zeros at runtime.
  function checkRuntime(expr: Expr, cScope: CompileScope, ln: number, extra: string[] = []): void {
    const allowed = [...ctx.repeatVars, ...extra, ...(link.derived ?? [])];
    const walk = (e: Expr): void => {
      switch (e.k) {
        case 'id': {
          const ok =
            e.name in cScope || e.name in ir.state || e.name in CONSTS || allowed.includes(e.name);
          if (!ok && ctx.circuit && CIRCUIT_NAME.test(e.name)) {
            if (ctx.inPart)
              throw new CompileError(
                `"${e.name}" is read off the circuit, so it can't set up a part; use state`,
                ln
              );
            derivedRefs.push({ name: e.name, ln });
            return;
          }
          if (!ok) {
            const cands = [
              ...Object.keys(cScope),
              ...Object.keys(ir.state),
              ...allowed,
              ...Object.keys(CONSTS),
            ];
            throw new CompileError(`"${e.name}" is not defined here${suggest(e.name, cands)}`, ln);
          }
          return;
        }
        case 'un':
          return walk(e.e);
        case 'bin':
          walk(e.l);
          walk(e.r);
          return;
        case 'call':
          if (!(e.fn in BUILTINS)) {
            throw new CompileError(`unknown function "${e.fn}"${suggest(e.fn, BUILTIN_NAMES)}`, ln);
          }
          e.args.forEach(walk);
          return;
        case 'tuple':
        case 'list':
          e.items.forEach(walk);
          return;
        case 'dict':
          e.entries.forEach(([, v]) => walk(v));
          return;
        case 'arrow':
          walk(e.from);
          walk(e.to);
          return;
        default:
          return;
      }
    };
    walk(expr);
  }

  function lowerR(expr: Expr, cScope: CompileScope, ln: number, extra: string[] = []): NumExpr {
    checkRuntime(expr, cScope, ln, extra);
    return lower(expr, cScope);
  }

  function lowerPairR(expr: Expr, cScope: CompileScope, ln: number): [NumExpr, NumExpr] {
    if (expr.k !== 'tuple' || expr.items.length < 2) {
      throw new CompileError('expected a (x, y) pair', ln);
    }
    return [lowerR(expr.items[0], cScope, ln), lowerR(expr.items[1], cScope, ln)];
  }

  function lowerTripleR(expr: Expr, cScope: CompileScope, ln: number): [NumExpr, NumExpr, NumExpr] {
    if (expr.k !== 'tuple' || expr.items.length !== 3) {
      throw new CompileError('expected an (x, y, z) triple', ln);
    }
    return [
      lowerR(expr.items[0], cScope, ln),
      lowerR(expr.items[1], cScope, ln),
      lowerR(expr.items[2], cScope, ln),
    ];
  }

  function propLowerR(
    props: PropMap,
    key: string,
    cScope: CompileScope,
    ln: number
  ): NumExpr | undefined {
    const v = props.get(key);
    if (v == null || v === true) return undefined;
    return lowerR(v, cScope, ln);
  }

  // text with ${} becomes {parts}: static strings + lowered expression trees.
  // plain text stays a plain string.
  function liveText(text: string, cScope: CompileScope, ln: number) {
    if (!text.includes('${')) return text;
    const parts: (string | ExprIR)[] = [];
    const re = /\$\{([^}]+)\}/g;
    let last = 0;
    let m: RegExpExecArray | null;
    while ((m = re.exec(text)) !== null) {
      if (m.index > last) parts.push(text.slice(last, m.index));
      let frag: Expr;
      try {
        frag = parseExprTokens(lex(m[1]));
      } catch {
        throw new CompileError(`bad expression in \${${m[1]}}`, ln);
      }
      checkRuntime(frag, cScope, ln);
      parts.push(lowerShown(frag, cScope));
      last = m.index + m[0].length;
    }
    if (last < text.length) parts.push(text.slice(last));
    return { parts };
  }

  function shownText(text: Expr, cScope: CompileScope, ln: number) {
    if (text.k === 'str')
      return liveText(text.fstr ? evalFstr(text.v, cScope) : text.v, cScope, ln);
    checkRuntime(text, cScope, ln);
    return { parts: [lowerShown(text, cScope)] };
  }

  function fits(keyword: string, props: PropMap, ln: number) {
    const type = ir.space?.type;
    if (!type) return;
    const spec = specOf(keyword);
    if (spec.spaces && !spec.spaces.includes(type))
      throw new CompileError(
        `${keyword} needs ${spaceWords(spec.spaces)} scene, not a ${type}`,
        ln
      );
    for (const p of propsOf(spec))
      if (p.spaces && props.has(p.name) && !p.spaces.includes(type))
        throw new CompileError(
          `${p.name}: isn't supported in a ${type} scene yet, only in ${spaceWords(p.spaces)}`,
          ln
        );
  }

  function bindTo(name: string, what: string, ln: number): string {
    if (!(name in ir.state)) {
      throw new CompileError(
        `${what} binds "${name}" but there is no such state${suggest(name, Object.keys(ir.state))}`,
        ln
      );
    }
    if (isClock(ir.state[name]))
      throw new CompileError(
        `${what} can't move "${name}": "${name}" is a clock, only time moves it. bind its rate's param instead`,
        ln
      );
    return name;
  }

  function applyCommon(obj: any, props: PropMap, cScope: CompileScope, ln: number) {
    const color = propStr(props, 'color', cScope);
    const style = propStr(props, 'style', cScope);
    const show = props.get('show');
    const width = props.get('width');
    if (color) obj.color = roleColor(color, roles);
    if (color && roles[color]) obj.role = color;
    const alpha = props.get('alpha');
    if (alpha && alpha !== true) obj.alpha = lowerR(alpha, cScope, ln);
    const draw = props.get('draw');
    if (draw && draw !== true && draw.k === 'id' && draw.name === 'auto') {
      if (obj.type !== 'curve') throw new CompileError('draw: auto only works on a curve', ln);
      if (style)
        throw new CompileError('a curve that draws on has to be solid, not dashed or dotted', ln);
      obj.drawOn = true;
    } else if (draw && draw !== true) obj.draw = lowerR(draw, cScope, ln);
    const ghost = props.get('ghost');
    if (ghost !== undefined) {
      if (ghost === true || ghost.k !== 'dict' || ghost.entries.length !== 1)
        throw new CompileError('ghost: takes one param and its values, like { a: [1, 2, 3] }', ln);
      const [param, list] = ghost.entries[0];
      if (!(param in ir.state))
        throw new CompileError(
          `ghost: "${param}" is not a param here${suggest(param, Object.keys(ir.state))}`,
          ln
        );
      if (list.k !== 'list' || !list.items.length || list.items.length > 12)
        throw new CompileError('ghost: needs a list of 1 to 12 values', ln);
      obj.ghost = { param, values: list.items.map((e) => cNum(e, cScope, ln)) };
    }
    if (style) obj.style = style;
    if (props.get('context') === true) obj.context = true;
    if (show && show !== true) obj.visibleIf = asIR(lowerR(show, cScope, ln));
    if (width && width !== true) {
      const w = lowerR(width, cScope, ln);
      if (typeof w !== 'number') {
        throw new CompileError('width must be a constant number', ln);
      }
      obj.strokeWidth = w;
    }
  }

  function declare(name: string, def: SceneIR['state'][string], ln: number) {
    if (name in CONSTS)
      throw new CompileError(
        `"${name}" is the built-in constant ${Number(CONSTS[name].toFixed(3))}, and the constant wins wherever the name is used. give this state another name`,
        ln
      );
    if (shared.includes(name))
      throw new CompileError(
        `"${name}" is already declared in another scene on this slide; the scenes share one state, so declare it once`,
        ln
      );
    ir.state[name] = def;
  }

  function run(stmts: Stmt[], cScope: CompileScope) {
    for (const s of stmts) emitStmt(s, cScope);
  }

  function emitStmt(s: Stmt, cScope: CompileScope) {
    if (link.stateOnly && !DECLARING.has(s.k)) return;
    (EMITTERS[s.k] as Emitter<Stmt['k']> | undefined)?.(s, cScope, ctx);
  }

  run(stmts, {});
  if (link.stateOnly) return ir;
  if (ctx.circuit) checkCircuit(ir, derivedRefs, partLines);

  if (!link.attention) checkAttention(attention, ir.objects);

  for (const m of morphs) {
    const a = ir.objects.find((o: any) => o.id === m.from);
    const b = ir.objects.find((o: any) => o.id === m.to);
    const ids = ir.objects.map((o: any) => o.id);
    if (!a) throw new CompileError(`morph: no object "${m.from}"${suggest(m.from, ids)}`, m.ln);
    if (!b) throw new CompileError(`morph: no object "${m.to}"${suggest(m.to, ids)}`, m.ln);
    if (a === b) throw new CompileError('morph needs two different objects', m.ln);
    if (isPart(a) || isPart(b))
      throw new CompileError(
        'morph fades objects; a circuit part is either in or out, use show:',
        m.ln
      );
    const out = { k: 'bin', op: '-', l: { k: 'num', v: 1 }, r: m.by } as ExprIR;
    a.alpha = a.alpha == null ? out : { k: 'bin', op: '*', l: asIR(a.alpha), r: out };
    b.alpha = b.alpha == null ? m.by : { k: 'bin', op: '*', l: asIR(b.alpha), r: m.by };
    for (const axis of ['x', 'y', 'z']) {
      if (a[axis] === undefined || b[axis] === undefined) continue;
      const [p, q] = [asIR(a[axis]), asIR(b[axis])];
      const lerp = (): ExprIR => ({
        k: 'bin',
        op: '+',
        l: p,
        r: { k: 'bin', op: '*', l: { k: 'bin', op: '-', l: q, r: p }, r: m.by },
      });
      a[axis] = lerp();
      b[axis] = lerp();
    }
  }

  for (const cut of cuts) {
    const gas = ir.objects.find((o: { id: string }) => o.id === cut.gas);
    if (gas?.type !== 'gas')
      throw new CompileError(
        `"${cut.gas}" is not a gas here${suggest(
          cut.gas,
          ir.objects
            .filter((o: { type: string }) => o.type === 'gas')
            .map((o: { id: string }) => o.id)
        )}`,
        cut.ln
      );
    if (gas.path) throw new CompileError('a cut goes across a straight gas, not a loop', cut.ln);
    if (gas.cuts.length) throw new CompileError(`"${cut.gas}" already has a cut`, cut.ln);
    if (cut.x <= Math.min(gas.from[0], gas.to[0]) || cut.x >= Math.max(gas.from[0], gas.to[0]))
      throw new CompileError('the cut has to be inside the gas, between its two ends', cut.ln);
    gas.cuts.push({
      id: cut.id,
      x: cut.x,
      ...(cut.show && { show: cut.show }),
      ...(cut.count && { count: cut.count }),
    });
  }

  if (Object.keys(roles).length) {
    for (const o of ir.objects) {
      if (o.type !== 'label') continue;
      if (typeof o.text === 'string') o.text = applyRoles(o.text, roles, () => {});
      else if (o.text?.parts)
        o.text.parts = o.text.parts.map((p: unknown) =>
          typeof p === 'string' ? applyRoles(p, roles, () => {}) : p
        );
    }
  }

  if (!ir.space) throw new CompileError('missing scene declaration');
  for (const name of shared) delete ir.state[name];
  if (!ir.controls.length) delete ir.controls;
  if (!ir.timeline.length) delete ir.timeline;

  const result = sceneSchema.safeParse(ir);
  if (!result.success) {
    const first = result.error.issues[0];
    throw new CompileError(`invalid scene IR: ${first.path.join('.')} - ${first.message}`);
  }
  return result.data;
}

export function checkAttention(attention: Attention[], objects: { id: string }[]) {
  const objectIds = objects.map((o) => o.id);
  for (const a of attention) {
    for (const id of a.ids) {
      if (!objectIds.includes(id))
        throw new CompileError(`${a.key}: no object "${id}"${suggest(id, objectIds)}`, a.ln);
    }
  }
}
