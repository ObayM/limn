import type {
  Expr,
  PropMap,
  Stmt,
  SlideStmt,
  Branch,
  WorkedStep,
  WorkedStmt,
  ExerciseCommon,
} from './ast';
import type { SceneIR, PaneIR, SceneObject } from '@/engine/ir/types';
import type { LessonIR, BlockIR, SceneBlockIR } from '@/engine/ir/lesson';
import type { VideoIR } from '@/engine/ir/video';
import { videoSchema, VIDEO_IR_VERSION } from '@/engine/ir/video';
import type { ExprIR, NumExpr, UnOp, BinOp, Value } from '@/engine/expr';
import { sceneSchema, MAX_CURVE_STEPS, CARRIERS } from '@/engine/ir/schema';
import {
  lessonSchema,
  mapBodyText,
  slideProse,
  slideScenes,
  LESSON_IR_VERSION,
} from '@/engine/ir/lesson';
import { evalExpr, ExprError, BUILTINS, BUILTIN_NAMES, CONSTS } from '@/engine/expr';
import { lex } from './lexer';
import { parseExprTokens } from './parser';
import { CompileError } from './errors';
import { splitTemplate, countSlots, type TemplateSeg } from './template';
import { memoryRefs, MEMORY_REF } from '@/engine/runtime/memory';
import { DRAG_MARK, LIVE_SPAN } from '@/engine/live';
import { lowerNew } from '@/engine/worked';
import { withinTolerance } from '@/engine/checks/number';
import { parseTypedExpr, exprNames } from '@/engine/checks/expression';
import { variantScope } from '@/engine/runtime/variant';
import {
  applyRoles,
  roleColor,
  isColorToken,
  COLOR_TOKENS,
  STANDARD_ROLES,
  type Roles,
  type ColorToken,
} from '@/engine/roles';
import { LESSON_DIFFICULTIES, LESSON_ICONS, LESSON_KINDS, SLIDE_BEATS } from './icons';
import { propNames, specOf } from './spec';
import { circuitNames, isAutoId, isPart, nodeKey, type PartIR } from '@/engine/circuit/parts';

type CompileScope = Record<string, number | boolean>;
type Macros = Map<string, { params: string[]; body: Stmt[] }>;

// parser Expr → ExprIR for the evaluable subset. tuple/list/dict/arrow are
// compile-time shapes the emitter destructures itself — they never evaluate.
function toExprIR(expr: Expr): ExprIR {
  switch (expr.k) {
    case 'num':
      return { k: 'num', v: expr.v };
    case 'bool':
      return { k: 'bool', v: expr.v };
    case 'str':
      return { k: 'str', v: expr.v };
    case 'id':
      return { k: 'id', name: expr.name };
    case 'un':
      return { k: 'un', op: expr.op as UnOp, e: toExprIR(expr.e) };
    case 'bin':
      return { k: 'bin', op: expr.op as BinOp, l: toExprIR(expr.l), r: toExprIR(expr.r) };
    case 'call':
      return { k: 'call', fn: expr.fn, args: expr.args.map(toExprIR) };
    default:
      throw new CompileError(`cannot evaluate "${expr.k}" at compile time`);
  }
}

function compileEval(expr: Expr, scope: CompileScope): number | boolean {
  let v;
  try {
    v = evalExpr(toExprIR(expr), scope);
  } catch (e) {
    if (e instanceof ExprError) throw new CompileError(e.message);
    throw e;
  }
  if (typeof v === 'string') throw new CompileError(`cannot use a string here`);
  return v;
}

// tiny levenshtein so typos get a "did you mean" hint
function lev(a: string, b: string): number {
  const dp: number[][] = Array.from({ length: a.length + 1 }, (_, i) => {
    const row = new Array<number>(b.length + 1).fill(0);
    row[0] = i;
    return row;
  });
  for (let j = 1; j <= b.length; j++) dp[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      dp[i][j] = Math.min(
        dp[i - 1][j] + 1,
        dp[i][j - 1] + 1,
        dp[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)
      );
    }
  }
  return dp[a.length][b.length];
}

function suggest(name: string, cands: Iterable<string>): string {
  let best = '';
  let bestD = Infinity;
  for (const c of cands) {
    const d = lev(name, c);
    if (d < bestD) {
      best = c;
      bestD = d;
    }
  }
  // bestD < name.length keeps single-char typos from matching random single-char names
  return best && bestD <= 2 && bestD < name.length ? ` — did you mean "${best}"?` : '';
}

function freeIds(e: Expr): string[] {
  switch (e.k) {
    case 'id':
      return [e.name];
    case 'un':
      return freeIds(e.e);
    case 'bin':
      return [...freeIds(e.l), ...freeIds(e.r)];
    case 'call':
      return e.args.flatMap(freeIds);
    case 'tuple':
    case 'list':
      return e.items.flatMap(freeIds);
    default:
      return [];
  }
}

function treeAt(expr: Expr, ln: number): ExprIR {
  try {
    return toExprIR(expr);
  } catch (e) {
    if (e instanceof CompileError) throw new CompileError(e.message, ln);
    throw e;
  }
}

// compile-time positions (loop bounds, param inits, prop numbers...) must fully
// resolve against the compile scope — unknowns are errors now, not silent zeros
function checkCompileIds(tree: ExprIR, scope: CompileScope, ln: number): void {
  const walk = (e: ExprIR): void => {
    switch (e.k) {
      case 'id':
        if (!(e.name in scope) && !(e.name in CONSTS)) {
          const cands = [...Object.keys(scope), ...Object.keys(CONSTS)];
          throw new CompileError(
            `"${e.name}" is not a compile-time value here${suggest(e.name, cands)}`,
            ln
          );
        }
        return;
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
      default:
        return;
    }
  };
  walk(tree);
}

function cNum(expr: Expr, scope: CompileScope, ln: number): number {
  const tree = treeAt(expr, ln);
  checkCompileIds(tree, scope, ln);
  let v: Value;
  try {
    v = evalExpr(tree, scope);
  } catch (e) {
    if (e instanceof ExprError) throw new CompileError(e.message, ln);
    throw e;
  }
  if (typeof v === 'string') throw new CompileError('expected a number, got a string', ln);
  return typeof v === 'boolean' ? (v ? 1 : 0) : v;
}

// substitute compile-time bindings (loop vars, lets, macro params) into the
// tree so the IR never references them — they don't exist at runtime
function lowerTree(expr: Expr, cScope: CompileScope): ExprIR {
  switch (expr.k) {
    case 'id': {
      if (expr.name in cScope) {
        const v = cScope[expr.name];
        return typeof v === 'boolean' ? { k: 'bool', v } : { k: 'num', v };
      }
      return { k: 'id', name: expr.name };
    }
    case 'num':
      return { k: 'num', v: expr.v };
    case 'bool':
      return { k: 'bool', v: expr.v };
    case 'str':
      return { k: 'str', v: expr.v };
    case 'un':
      return { k: 'un', op: expr.op as UnOp, e: lowerTree(expr.e, cScope) };
    case 'bin':
      return {
        k: 'bin',
        op: expr.op as BinOp,
        l: lowerTree(expr.l, cScope),
        r: lowerTree(expr.r, cScope),
      };
    case 'call':
      return { k: 'call', fn: expr.fn, args: expr.args.map((a) => lowerTree(a, cScope)) };
    default:
      throw new CompileError(`cannot use a ${expr.k} as a runtime expression`);
  }
}

const asIR = (n: NumExpr): ExprIR => (typeof n === 'number' ? { k: 'num', v: n } : n);

// bottom-up constant folding: children first, then the node. pure math becomes
// a plain number in the IR; anything referencing state stays a tree.
function foldIR(e: ExprIR): NumExpr {
  let node: ExprIR = e;
  if (e.k === 'un') node = { ...e, e: asIR(foldIR(e.e)) };
  else if (e.k === 'bin') node = { ...e, l: asIR(foldIR(e.l)), r: asIR(foldIR(e.r)) };
  else if (e.k === 'call') node = { ...e, args: e.args.map((a) => asIR(foldIR(a))) };
  try {
    const v = evalExpr(node, {});
    // JSON can't carry Infinity/NaN, so non-finite results stay as trees
    if (typeof v === 'number') return Number.isFinite(v) ? v : node;
    if (typeof v === 'boolean') return { k: 'bool', v };
    return node;
  } catch {
    return node;
  }
}

function lower(expr: Expr, cScope: CompileScope): NumExpr {
  return foldIR(lowerTree(expr, cScope));
}

// sci() and sig() say how a value is written, so inside text the call has to
// survive folding even when its arguments are constants
function lowerShown(expr: Expr, cScope: CompileScope): ExprIR {
  if (expr.k !== 'call' || !['sci', 'sig', 'fixed'].includes(expr.fn))
    return asIR(lower(expr, cScope));
  return { k: 'call', fn: expr.fn, args: expr.args.map((a) => asIR(lower(a, cScope))) };
}

function cBool(expr: Expr, scope: CompileScope, ln: number): boolean {
  const tree = treeAt(expr, ln);
  checkCompileIds(tree, scope, ln);
  try {
    const v = evalExpr(tree, scope);
    return typeof v === 'string' ? v !== '' : Boolean(v);
  } catch (e) {
    if (e instanceof ExprError) throw new CompileError(e.message, ln);
    throw e;
  }
}

function ser(expr: Expr, cScope: CompileScope): string {
  switch (expr.k) {
    case 'num':
      return String(expr.v);
    case 'bool':
      return expr.v ? 'true' : 'false';
    case 'str':
      return expr.v;
    case 'id': {
      if (expr.name in cScope) {
        const v = cScope[expr.name];
        return typeof v === 'number' ? niceNum(v) : String(v);
      }
      return expr.name;
    }
    case 'un': {
      const op = expr.op === 'not' ? '!' : expr.op;
      return `(${op}${ser(expr.e, cScope)})`;
    }
    case 'bin': {
      const l = ser(expr.l, cScope);
      const r = ser(expr.r, cScope);
      const op = expr.op === 'and' ? '&&' : expr.op === 'or' ? '||' : expr.op;
      return `(${l}${op}${r})`;
    }
    case 'call':
      return `${expr.fn}(${expr.args.map((a) => ser(a, cScope)).join(',')})`;
    case 'tuple':
      return expr.items.map((i) => ser(i, cScope)).join(',');
    default:
      throw new CompileError(`cannot serialize "${expr.k}" as a runtime expression`);
  }
}

function evalFstr(raw: string, cScope: CompileScope): string {
  return raw.replace(/\{([^}]+)\}/g, (_, e: string) => {
    try {
      // the {} fragment is raw source — parse it properly, no string eval
      const v = compileEval(parseExprTokens(lex(e.trim())), cScope);
      const num = typeof v === 'boolean' ? (v ? 1 : 0) : v;
      if (Number.isFinite(num)) return niceNum(num);
    } catch {}
    return '${' + e + '}';
  });
}

function evalId(expr: Expr, cScope: CompileScope, ln: number): string {
  if (expr.k === 'id') return expr.name;
  if (expr.k === 'str') return expr.fstr ? evalFstr(expr.v, cScope) : expr.v;
  throw new CompileError('expected an identifier or string as object id', ln);
}

function parseSnap(expr: Expr, ln: number): number | [number, number] | 'grid' {
  if (expr.k === 'id' && expr.name === 'grid') return 'grid';
  if (expr.k === 'num') return expr.v;
  if (expr.k === 'tuple' && expr.items.length === 2) {
    const [a, b] = expr.items;
    if (a.k === 'num' && b.k === 'num') return [a.v, b.v];
  }
  throw new CompileError('snap must be a number, (number, number), or grid', ln);
}

const DRAG3_AXES = ['x', 'y', 'z', 'xy', 'xz', 'yz'];

// a prop nobody reads used to vanish from the IR without a word, so a typo or
// a feature that doesn't exist looked like it compiled
function onlyProps(props: PropMap, known: readonly string[], what: string, ln: number): void {
  for (const key of props.keys()) {
    if (!known.includes(key))
      throw new CompileError(`${what} has no "${key}" property${suggest(key, known)}`, ln);
  }
}

function known(keyword: string, props: PropMap, ln: number): void {
  onlyProps(props, propNames(specOf(keyword)), keyword, ln);
}

const GAS_PROPS = [
  'count',
  'seed',
  'speed',
  'free',
  'r',
  'lattice',
  'push',
  'electrons',
  'run',
  'drift',
  'mark',
  'show',
];
const NOTE_PROPS = ['color', 'show', 'width', 'alpha'];
const SPAN_PROPS = {
  brace: ['label', 'flip'],
  dimension: ['label', 'offset', 'style'],
  slope: ['run', 'rise', 'over', 'style'],
  highlight: ['pad', 'opacity'],
};

function propNum(
  props: PropMap,
  key: string,
  ln: number,
  cScope: CompileScope = {}
): number | undefined {
  const v = props.get(key);
  if (v == null || v === true) return undefined;
  if (v.k === 'list' || v.k === 'dict' || v.k === 'arrow' || v.k === 'tuple') {
    throw new CompileError(`prop "${key}" must be a number`, ln);
  }
  return cNum(v, cScope, ln);
}

function propStr(props: PropMap, key: string, cScope: CompileScope): string | undefined {
  const v = props.get(key);
  if (v == null || v === true) return undefined;
  if (v.k === 'str') return v.fstr ? evalFstr(v.v, cScope) : v.v;
  if (v.k === 'id') return v.name;
  return ser(v, cScope);
}

function propDict(
  props: PropMap,
  key: string,
  ln: number
): Record<string, number | boolean> | undefined {
  const v = props.get(key);
  if (v == null) return undefined;
  if (v === true || v.k !== 'dict')
    throw new CompileError(`prop "${key}" must be a { key: value } dict`, ln);
  const out: Record<string, number | boolean> = {};
  for (const [k, e] of v.entries) {
    if (e.k === 'bool') {
      out[k] = e.v;
      continue;
    }
    out[k] = cNum(e, {}, ln);
  }
  return out;
}

function showmeDict(v: Expr | true | undefined, ln: number) {
  if (v == null) return undefined;
  if (v === true || v.k !== 'dict')
    throw new CompileError('prop "showme" must be a { key: value } dict', ln);
  const out: Record<string, number | boolean | string> = {};
  for (const [k, e] of v.entries) out[k] = e.k === 'str' || e.k === 'bool' ? e.v : cNum(e, {}, ln);
  return out;
}

function niceNum(v: number): string {
  return String(Math.round(v * 1e9) / 1e9);
}

type Attention = { ids: string[]; key: string; ln: number };

type PaneLink = {
  shared?: SceneIR['state'];
  stateOnly?: boolean;
  attention?: Attention[];
  derived?: string[];
};

const DECLARING = new Set([
  'let',
  'def',
  'for_s',
  'if_s',
  'call_s',
  'scene',
  'param',
  'bool_d',
  'choice_d',
]);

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
  let autoLabelId = 0;
  let circuit = false;
  let inPart = false;
  const derivedRefs: { name: string; ln: number }[] = [];
  const partLines = new Map<object, number>();
  // vars bound by an enclosing `repeat` — valid runtime ids inside its body,
  // resolved by the renderer at expand time, not here
  let repeatVars: string[] = [];

  // runtime-bound expressions may only reference declared state (+ frame vars
  // like `x` in a curve). typos and use-before-declare become compile errors
  // here instead of silent zeros at runtime.
  function checkRuntime(expr: Expr, cScope: CompileScope, ln: number, extra: string[] = []): void {
    const allowed = [...repeatVars, ...extra, ...(link.derived ?? [])];
    const walk = (e: Expr): void => {
      switch (e.k) {
        case 'id': {
          const ok =
            e.name in cScope || e.name in ir.state || e.name in CONSTS || allowed.includes(e.name);
          if (!ok && circuit && CIRCUIT_NAME.test(e.name)) {
            if (inPart)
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

  function flatOnly(what: string, ln: number) {
    const type = ir.space?.type;
    if (type === 'numberline' || type === 'space3')
      throw new CompileError(`${what} needs a plane or a circuit scene, not a ${type}`, ln);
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

  function emitPart(s: Extract<Stmt, { k: 'part' }>, cScope: CompileScope, text: unknown) {
    const pts = s.pts.map((p) => {
      if (p.k !== 'tuple' || p.items.length !== 2)
        throw new CompileError(`${s.kind} points are (x, y) pairs`, s.ln);
      return [cNum(p.items[0], cScope, s.ln), cNum(p.items[1], cScope, s.ln)] as [number, number];
    });
    const named = s.id ? evalId(s.id, cScope, s.ln) : null;
    const push = (obj: any) => {
      applyCommon(obj, s.props, cScope, s.ln);
      if (obj.alpha !== undefined || obj.draw !== undefined || obj.ghost !== undefined)
        throw new CompileError(
          `a ${s.kind} is either in the circuit or not; use show: instead of alpha:, draw: or ghost:`,
          s.ln
        );
      partLines.set(obj, s.ln);
      ir.objects.push(obj);
    };
    if (s.kind === 'node') {
      if (!named) throw new CompileError('a node needs a name, like node a = (0, 4)', s.ln);
      if (pts.length !== 1) throw new CompileError('a node is one point, like (0, 4)', s.ln);
      push({
        id: named,
        type: 'part',
        kind: 'node',
        from: pts[0],
        to: pts[0],
        ...(text !== undefined && { label: text }),
      });
      return;
    }
    if (pts.length < 2)
      throw new CompileError(`${s.kind} needs two ends, like (0, 0) -> (0, 4)`, s.ln);
    if (s.kind !== 'wire' && pts.length > 2)
      throw new CompileError(`only a wire can bend; ${s.kind} goes between two points`, s.ln);
    if (named && pts.length > 2)
      throw new CompileError(
        'a bent wire has no single current, so it cannot be named; name one straight piece',
        s.ln
      );
    for (let i = 1; i < pts.length; i++) {
      if (nodeKey(pts[i - 1]) === nodeKey(pts[i]))
        throw new CompileError(`${s.kind} starts and ends at the same point`, s.ln);
    }
    const need = (key: string) => {
      const v = propLowerR(s.props, key, cScope, s.ln);
      if (v == null) throw new CompileError(`${s.kind} needs ${key}:`, s.ln);
      return v;
    };
    const extra: any = {};
    const signs = s.props.get('signs');
    if (signs !== undefined && s.kind !== 'battery')
      throw new CompileError('signs: only a battery has + and - terminals to mark', s.ln);
    if (s.kind === 'battery') {
      extra.emf = need('emf');
      const rin = propLowerR(s.props, 'rin', cScope, s.ln);
      if (rin != null) extra.rin = rin;
      if (signs === true || (signs !== undefined && cBool(signs, cScope, s.ln))) extra.signs = true;
    }
    if (s.kind === 'resistor' || s.kind === 'lamp' || s.kind === 'rheostat')
      extra.ohm = need('ohm');
    if (s.kind === 'lamp') {
      const full = propNum(s.props, 'full', s.ln, cScope);
      if (full != null) {
        if (!(full > 0)) throw new CompileError('full: is a power in watts, above 0', s.ln);
        extra.full = full;
      }
    }
    if (s.kind === 'switch') {
      const closed = s.props.get('closed');
      if (closed === undefined || closed === true)
        throw new CompileError(
          'switch needs closed: a bool to flip it by tapping, or true/false',
          s.ln
        );
      if (closed.k === 'id' && ir.state[closed.name]?.type === 'boolean') extra.bind = closed.name;
      else extra.closed = lowerR(closed, cScope, s.ln);
    }
    for (let i = 1; i < pts.length; i++) {
      push({
        id: named ?? `__part_${autoLabelId++}`,
        type: 'part',
        kind: s.kind,
        from: pts[i - 1],
        to: pts[i],
        ...extra,
        ...(text !== undefined && i === 1 && { label: text }),
      });
    }
  }

  function run(stmts: Stmt[], cScope: CompileScope) {
    for (const s of stmts) emitStmt(s, cScope);
  }

  function emitStmt(s: Stmt, cScope: CompileScope) {
    if (link.stateOnly && !DECLARING.has(s.k)) return;
    switch (s.k) {
      case 'let': {
        (cScope as any)[s.name] = compileEval(s.value, cScope);
        break;
      }

      case 'def': {
        macros.set(s.name, { params: s.params, body: s.body });
        break;
      }

      case 'for_s': {
        const startV = cNum(s.start, cScope, s.ln);
        const endV = cNum(s.end, cScope, s.ln);
        const stepV = s.step ? cNum(s.step, cScope, s.ln) : 1;
        if (!(stepV > 0)) throw new CompileError('range step must be > 0', s.ln);
        let count = 0;
        for (let v = startV; v < endV - 1e-9; v += stepV) {
          if (++count > 5000) throw new CompileError('range exceeded 5000 iterations', s.ln);
          const iterScope = { ...cScope, [s.var]: Math.round(v * 1e9) / 1e9 };
          run(s.body, iterScope);
        }
        break;
      }

      case 'repeat_s': {
        const startV = cNum(s.start, cScope, s.ln);
        if (startV !== 0) throw new CompileError('repeat range must start at 0', s.ln);
        if (repeatVars.includes(s.var))
          throw new CompileError(
            `repeat variable "${s.var}" is already used by an enclosing repeat`,
            s.ln
          );
        const count = lowerR(s.count, cScope, s.ln);

        const savedObjects = ir.objects;
        const savedRepeatVars = repeatVars;
        ir.objects = [];
        repeatVars = [...repeatVars, s.var];
        run(s.body, cScope);
        const body = ir.objects;
        ir.objects = savedObjects;
        repeatVars = savedRepeatVars;

        if (!body.length) throw new CompileError('repeat body has no objects', s.ln);
        ir.objects.push({
          id: `__repeat_${autoLabelId++}`,
          type: 'repeat',
          var: s.var,
          count,
          body,
        });
        break;
      }

      case 'if_s': {
        for (const { cond, body } of s.cases) {
          const take = cBool(cond, cScope, s.ln);
          if (take) {
            run(body, { ...cScope });
            return;
          }
        }
        if (s.elseBody) run(s.elseBody, { ...cScope });
        break;
      }

      case 'reveal': {
        const savedObjects = ir.objects;
        ir.objects = [];
        run(s.body, cScope);
        const revealed = ir.objects;
        ir.objects = savedObjects;
        if (!revealed.length) throw new CompileError('reveal body has no objects', s.ln);
        if (revealed.some(isPart))
          throw new CompileError(
            'a circuit part cannot be revealed; give it show: with a bool and set that instead',
            s.ln
          );
        for (const obj of revealed) obj.phase = 'reveal';
        ir.objects.push(...revealed);
        break;
      }

      case 'call_s': {
        const macro = macros.get(s.fn);
        if (!macro) throw new CompileError(`undefined macro "${s.fn}"`, s.ln);
        if (s.args.length !== macro.params.length) {
          throw new CompileError(
            `"${s.fn}" expects ${macro.params.length} args, got ${s.args.length}`,
            s.ln
          );
        }
        const callScope: CompileScope = { ...cScope };
        for (let i = 0; i < macro.params.length; i++) {
          callScope[macro.params[i]] = compileEval(s.args[i], cScope);
        }
        run(macro.body, callScope);
        break;
      }

      case 'scene': {
        if (link.stateOnly) {
          run(s.children, cScope);
          break;
        }
        const xV = s.props.get('x');
        const yV = s.props.get('y');
        if (!xV || xV === true || xV.k !== 'list')
          throw new CompileError('scene needs x: [min, max]', s.ln);
        const isNumberline = s.spaceType === 'numberline';
        circuit = s.spaceType === 'circuit';
        const probeV = s.props.get('probe');
        if (probeV !== undefined && !circuit)
          throw new CompileError('probe: only means something in a scene circuit', s.ln);
        const probe = probeV === true || (probeV !== undefined && cBool(probeV, cScope, s.ln));
        const heightV = s.props.get('height');
        if (heightV !== undefined && !circuit)
          throw new CompileError('height: only means something in a scene circuit', s.ln);
        const carriersV = s.props.get('carriers');
        if (carriersV !== undefined && !circuit)
          throw new CompileError('carriers: only means something in a scene circuit', s.ln);
        if (carriersV !== undefined && (carriersV === true || carriersV.k !== 'id'))
          throw new CompileError(
            `carriers: is ${CARRIERS.join(', ')}, or the name of a choice between them`,
            s.ln
          );
        if (circuit) {
          for (const key of ['grid', 'axes', 'aspect'])
            if (s.props.has(key))
              throw new CompileError(`a circuit scene has no ${key}: it is drawn to scale`, s.ln);
        }
        if (!isNumberline && (!yV || yV === true || yV.k !== 'list'))
          throw new CompileError('scene needs y: [min, max]', s.ln);
        const live = (e: Expr) => freeIds(e).some((n) => !(n in cScope) && !(n in CONSTS));
        const xLive = xV.items.some(live);
        const yLive = yV && yV !== true && yV.k === 'list' && yV.items.some(live);
        if ((xLive || yLive) && isNumberline)
          throw new CompileError('a numberline cannot zoom; its x: must be constant', s.ln);
        if ((xLive || yLive) && circuit)
          throw new CompileError('a circuit cannot zoom; its x: and y: must be constant', s.ln);
        const xD = xLive
          ? ([0, 1] as [number, number])
          : (xV.items.map((e) => cNum(e, cScope, s.ln)) as [number, number]);
        const yD =
          yV && yV !== true && yV.k === 'list'
            ? yLive
              ? ([0, 1] as [number, number])
              : (yV.items.map((e) => cNum(e, cScope, s.ln)) as [number, number])
            : undefined;
        const is3 = s.spaceType === 'space3';
        const zV = s.props.get('z');
        if (is3 && (!zV || zV === true || zV.k !== 'list'))
          throw new CompileError('a space3 scene needs z: [min, max]', s.ln);
        if (!is3 && zV) throw new CompileError('z: only means something in a space3 scene', s.ln);
        const zD =
          zV && zV !== true && zV.k === 'list'
            ? (zV.items.map((e) => cNum(e, cScope, s.ln)) as [number, number])
            : undefined;
        const camRaw = s.props.get('camera');
        if (camRaw && !is3)
          throw new CompileError('camera: only means something in a space3 scene', s.ln);
        if (camRaw && camRaw !== true && (camRaw.k !== 'list' || camRaw.items.length !== 2))
          throw new CompileError('camera: [azimuth, elevation] in degrees', s.ln);
        const axesRaw = s.props.get('axes');
        const axesV =
          axesRaw === undefined || axesRaw === true ? true : cBool(axesRaw, cScope, s.ln);
        const aspectV = s.props.get('aspect');
        if (aspectV !== undefined) {
          if (aspectV === true || aspectV.k !== 'id' || aspectV.name !== 'equal')
            throw new CompileError('aspect must be "equal"', s.ln);
          if (isNumberline)
            throw new CompileError('aspect: equal has no meaning on a numberline', s.ln);
        }
        ir.space = {
          type: s.spaceType,
          xDomain: xD,
          ...(yD && { yDomain: yD }),
          ...(zD && { zDomain: zD }),
          ...(s.props.has('grid') && { grid: true }),
          ...(s.props.has('axes') && { axes: axesV !== false }),
          ...(aspectV !== undefined && { aspect: 'equal' }),
          ...(circuit && { axes: false, aspect: 'equal' }),
          ...(probe && { probe: true }),
          ...(heightV === true && { height: true }),
        };
        const altV = s.props.get('alt');
        if (altV !== undefined) {
          if (altV === true || altV.k !== 'str' || !altV.v.trim())
            throw new CompileError('alt: needs a string describing the scene', s.ln);
          ir.space.alt = altV.v;
        }
        const AXIS_PROPS = ['name', 'unit', 'quantity'];
        for (const axis of ['x', 'y'] as const) {
          const raw = s.props.get(`${axis}.axis`);
          if (raw === undefined) continue;
          if (raw === true || raw.k !== 'dict')
            throw new CompileError(
              `${axis}: [min, max] { ... } takes name, unit and quantity`,
              s.ln
            );
          if (s.spaceType !== 'plane' && s.spaceType !== 'numberline')
            throw new CompileError(
              `${axis}: { ... } names the axis of a plane or a numberline, not a ${s.spaceType}`,
              s.ln
            );
          if (axis === 'y' && isNumberline)
            throw new CompileError('a numberline has one axis, so only x: takes a name', s.ln);
          const title: { name?: string; unit?: string; color?: string } = {};
          for (const [k, v] of raw.entries) {
            if (k === 'name' || k === 'unit') {
              if (v.k !== 'str' || !v.v.trim())
                throw new CompileError(
                  `${axis}: ${k}: needs a string, like ${k === 'name' ? 'name: "I"' : 'unit: "A"'}`,
                  s.ln
                );
              title[k] = v.v;
            } else if (k === 'quantity') {
              const c = v.k === 'id' ? roleColor(v.name, roles) : undefined;
              if (!c || !isColorToken(c))
                throw new CompileError(
                  `${axis}: quantity: takes a colour role or a colour, like quantity: current${v.k === 'id' ? suggest(v.name, [...Object.keys(roles), ...COLOR_TOKENS]) : ''}`,
                  s.ln
                );
              title.color = c;
            } else
              throw new CompileError(
                `${axis}: { ${k} } is not an axis prop; an axis takes name, unit and quantity${suggest(k, AXIS_PROPS)}`,
                s.ln
              );
          }
          if (!title.name && !title.unit)
            throw new CompileError(`${axis}: { ... } needs a name: or a unit: to show`, s.ln);
          ir.space[`${axis}Axis`] = title;
        }
        run(s.children, cScope);
        if (carriersV) {
          const name = carriersV.name;
          const fixed = CARRIERS.find((c) => c === name);
          const bound = ir.state[name];
          if (fixed) ir.space.carriers = fixed;
          else if (bound?.type !== 'enum')
            throw new CompileError(
              `carriers: "${name}" is not ${CARRIERS.join(', ')} or a choice declared here${suggest(name, CARRIERS)}`,
              s.ln
            );
          else {
            const odd = bound.options.find((o: string) => !CARRIERS.some((c) => c === o));
            if (odd !== undefined)
              throw new CompileError(
                `carriers: choice "${name}" offers "${odd}", but carriers are only ${CARRIERS.join(', ')}`,
                s.ln
              );
            ir.space.carriers = { bind: name };
          }
        }
        const viewOf = (list: Extract<Expr, { k: 'list' }>, axis: string) => {
          if (list.items.length !== 2) throw new CompileError(`${axis}: needs [min, max]`, s.ln);
          const view = list.items.map((e) => asIR(lowerR(e, cScope, s.ln))) as [ExprIR, ExprIR];
          const init: Record<string, Value> = {};
          for (const [k, d] of Object.entries(ir.state)) init[k] = (d as { init: Value }).init;
          let at: [number, number];
          try {
            at = view.map((e) => evalExpr(e, init as never)) as [number, number];
          } catch {
            throw new CompileError(
              `${axis}: has to work from the starting state alone; zoom with a param, not a circuit reading`,
              s.ln
            );
          }
          if (!(typeof at[0] === 'number' && typeof at[1] === 'number' && at[1] > at[0]))
            throw new CompileError(
              `${axis}: starts out empty; max has to be bigger than min`,
              s.ln
            );
          return { view, at };
        };
        if (xLive) {
          const { view, at } = viewOf(xV, 'x');
          ir.space.xView = view;
          ir.space.xDomain = at;
        }
        if (yLive && yV && typeof yV !== 'boolean' && yV.k === 'list') {
          const { view, at } = viewOf(yV, 'y');
          ir.space.yView = view;
          ir.space.yDomain = at;
        }
        // the camera usually spins on a param declared inside the scene, so it
        // can only be lowered once the children have registered their state
        if (camRaw && camRaw !== true && camRaw.k === 'list') {
          ir.space.camera = [
            lowerR(camRaw.items[0], cScope, s.ln),
            lowerR(camRaw.items[1], cScope, s.ln),
          ];
        }
        break;
      }

      case 'param': {
        const init = cNum(s.init, cScope, s.ln);
        const varDef: any = { type: 'number', init };
        const range = s.props.get('range');
        if (range && range !== true && range.k === 'list' && range.items.length >= 2) {
          varDef.min = cNum(range.items[0], cScope, s.ln);
          varDef.max = cNum(range.items[1], cScope, s.ln);
        }
        const step = propNum(s.props, 'step', s.ln, cScope);
        if (step != null) varDef.step = step;
        if (s.props.get('keep') === true) varDef.keep = true;
        const clock = s.props.get('clock');
        const wrap = propNum(s.props, 'wrap', s.ln, cScope);
        if (clock === undefined && wrap != null)
          throw new CompileError(
            'wrap: only means something with clock:, like param ph = 0 { clock: 1, wrap: 1 }',
            s.ln
          );
        if (clock !== undefined) {
          if (clock === true)
            throw new CompileError(
              'clock: needs a rate per second, like clock: 0.5 or clock: speed',
              s.ln
            );
          const fixed = ['range', 'step', 'keep'].find((k) => s.props.has(k));
          if (fixed)
            throw new CompileError(
              `"${s.name}" is a clock and moves on its own, so it takes no ${fixed === 'keep' ? 'keep' : `${fixed}:`}`,
              s.ln
            );
          varDef.clock = link.stateOnly ? lower(clock, cScope) : lowerR(clock, cScope, s.ln);
          if (wrap != null) {
            if (!(wrap > 0)) throw new CompileError(`wrap: has to be above 0, got ${wrap}`, s.ln);
            if (init < 0 || init >= wrap)
              throw new CompileError(
                `"${s.name}" starts at ${init}, outside [0, ${wrap}) where wrap: keeps it`,
                s.ln
              );
            varDef.wrap = wrap;
          }
        }
        declare(s.name, varDef, s.ln);
        break;
      }

      case 'bool_d': {
        declare(s.name, { type: 'boolean', init: Boolean(compileEval(s.init, cScope)) }, s.ln);
        break;
      }

      case 'choice_d': {
        if (s.init.k !== 'str')
          throw new CompileError('choice init must be a string literal', s.ln);
        const optsExpr = s.props.get('options');
        if (!optsExpr || optsExpr === true || optsExpr.k !== 'list' || !optsExpr.items.length) {
          throw new CompileError('choice needs options: [...]', s.ln);
        }
        const options = optsExpr.items.map((item) => {
          if (item.k !== 'str') throw new CompileError('choice options must be strings', s.ln);
          return item.v;
        });
        if (!options.includes(s.init.v)) {
          throw new CompileError(`choice init "${s.init.v}" is not in options`, s.ln);
        }
        declare(s.name, { type: 'enum', init: s.init.v, options }, s.ln);
        break;
      }

      case 'curve': {
        known('curve', s.props, s.ln);
        const id = evalId(s.id, cScope, s.ln);
        const obj: any = { id, type: 'curve' };
        if (s.expr.k === 'tuple') {
          // parametric: (x(t), y(t)) traced over t in [start, end]
          if (s.expr.items.length !== 2)
            throw new CompileError('a parametric curve is (x, y) — two components', s.ln);
          obj.xExpr = lowerR(s.expr.items[0], cScope, s.ln, ['t']);
          obj.yExpr = lowerR(s.expr.items[1], cScope, s.ln, ['t']);
          const t = s.props.get('t');
          if (!t || t === true || t.k !== 'list' || t.items.length < 2)
            throw new CompileError('a parametric curve needs t: [start, end]', s.ln);
          obj.tDomain = [cNum(t.items[0], cScope, s.ln), cNum(t.items[1], cScope, s.ln)];
          const steps = propNum(s.props, 'steps', s.ln, cScope);
          if (steps != null) {
            if (!Number.isInteger(steps) || steps < 2 || steps > MAX_CURVE_STEPS)
              throw new CompileError(
                `steps: must be a whole number from 2 to ${MAX_CURVE_STEPS}, got ${steps}`,
                s.ln
              );
            obj.tSteps = steps;
          }
        } else {
          obj.expr = lowerR(s.expr, cScope, s.ln, ['x']);
        }
        const where = s.props.get('where');
        if (where && where !== true) obj.where = asIR(lowerR(where, cScope, s.ln, ['x']));
        const label = s.props.get('label');
        if (label !== undefined) {
          if (label === true || label.k !== 'str')
            throw new CompileError('curve label: needs a string, like label: "f(x)"', s.ln);
          obj.label = shownText(label, cScope, s.ln);
        }
        applyCommon(obj, s.props, cScope, s.ln);
        ir.objects.push(obj);
        break;
      }

      case 'area': {
        known('area', s.props, s.ln);
        const id = evalId(s.id, cScope, s.ln);
        const obj: any = { id, type: 'area', expr: lowerR(s.expr, cScope, s.ln, ['x']) };
        const lowerB = s.props.get('lower');
        if (lowerB && lowerB !== true) obj.lower = lowerR(lowerB, cScope, s.ln, ['x']);
        const from = propLowerR(s.props, 'from', cScope, s.ln);
        const to = propLowerR(s.props, 'to', cScope, s.ln);
        if (from != null) obj.from = from;
        if (to != null) obj.to = to;
        const opacity = propNum(s.props, 'opacity', s.ln, cScope);
        if (opacity != null) obj.opacity = opacity;
        applyCommon(obj, s.props, cScope, s.ln);
        ir.objects.push(obj);
        break;
      }

      case 'point': {
        known('point', s.props, s.ln);
        const id = evalId(s.id, cScope, s.ln);
        const obj: any = { id, type: 'point' };
        if (s.pos) {
          const [x, y] = lowerPairR(s.pos, cScope, s.ln);
          obj.x = x;
          obj.y = y;
        } else {
          obj.x = 0;
          obj.y = 0;
        }
        const r = propNum(s.props, 'r', s.ln, cScope);
        if (r != null) obj.r = r;
        if (s.props.get('open')) obj.open = true;
        if (s.props.get('trace') === true) obj.trace = true;
        const label = propStr(s.props, 'label', cScope);
        if (label) obj.label = liveText(label, cScope, s.ln);
        const drag = s.props.get('drag');
        if (drag && drag !== true) {
          if (drag.k !== 'arrow') throw new CompileError('drag must be axis -> bind', s.ln);
          if (drag.from.k === 'call' && drag.from.fn === 'along') {
            if (drag.from.args.length !== 1 || drag.from.args[0].k !== 'id') {
              throw new CompileError('along(...) takes one object id', s.ln);
            }
            if (drag.to.k !== 'id') throw new CompileError('along(...) -> binds one param', s.ln);
            const ref = drag.from.args[0].name;
            const target = ir.objects.find((o: any) => o.id === ref);
            if (!target) {
              throw new CompileError(
                `along("${ref}") but no such object exists yet${suggest(
                  ref,
                  ir.objects.map((o: any) => o.id)
                )}`,
                s.ln
              );
            }
            if (target.type !== 'circle' && target.type !== 'line') {
              throw new CompileError(
                `along(...) needs a circle or a two-point line, but "${ref}" is a ${target.type}`,
                s.ln
              );
            }
            if (target.type === 'line' && target.x1 == null) {
              throw new CompileError(
                `along("${ref}") needs a two-point line, not one defined by through:/slope:`,
                s.ln
              );
            }
            obj.draggable = {
              bind: bindTo(drag.to.name, 'drag', s.ln),
              along: { ref },
            };
          } else {
            if (drag.from.k !== 'id' || !['x', 'y', 'xy'].includes(drag.from.name)) {
              throw new CompileError('drag axis must be x, y, or xy', s.ln);
            }
            const axis = drag.from.name;
            if (drag.to.k === 'id') {
              obj.draggable = { axis, bind: bindTo(drag.to.name, 'drag', s.ln) };
            } else if (drag.to.k === 'tuple' && drag.to.items.length === 2) {
              const bindX =
                drag.to.items[0].k === 'id' ? drag.to.items[0].name : ser(drag.to.items[0], cScope);
              const bindY =
                drag.to.items[1].k === 'id' ? drag.to.items[1].name : ser(drag.to.items[1], cScope);
              obj.draggable = {
                axis,
                bind: bindTo(bindX, 'drag', s.ln),
                bindY: bindTo(bindY, 'drag', s.ln),
              };
            } else {
              throw new CompileError(
                'drag binds one param (axis -> p) or two (xy -> (px, py))',
                s.ln
              );
            }
            const snap = s.props.get('snap');
            if (snap && snap !== true) obj.draggable.snap = parseSnap(snap, s.ln);
          }
        }
        applyCommon(obj, s.props, cScope, s.ln);
        ir.objects.push(obj);
        break;
      }

      case 'line': {
        known('line', s.props, s.ln);
        const id = evalId(s.id, cScope, s.ln);
        const obj: any = { id, type: 'line' };
        if (s.seg) {
          const [x1, y1] = lowerPairR(s.seg[0], cScope, s.ln);
          const [x2, y2] = lowerPairR(s.seg[1], cScope, s.ln);
          obj.x1 = x1;
          obj.y1 = y1;
          obj.x2 = x2;
          obj.y2 = y2;
        } else {
          const through = propStr(s.props, 'through', cScope);
          const slope = propLowerR(s.props, 'slope', cScope, s.ln);
          if (through) {
            if (!ir.objects.some((o: any) => o.id === through)) {
              throw new CompileError(
                `line goes through "${through}" but no such object exists yet${suggest(
                  through,
                  ir.objects.map((o: any) => o.id)
                )}`,
                s.ln
              );
            }
            obj.through = through;
          }
          if (slope != null) obj.slope = slope;
        }
        applyCommon(obj, s.props, cScope, s.ln);
        ir.objects.push(obj);
        break;
      }

      case 'label': {
        const id = s.id ? evalId(s.id, cScope, s.ln) : `__lbl_${autoLabelId++}`;
        if (s.at.k !== 'tuple' || s.at.items.length < 2) {
          throw new CompileError('label at needs a (x, y) position', s.ln);
        }
        const x = lowerR(s.at.items[0], cScope, s.ln);
        const y = lowerR(s.at.items[1], cScope, s.ln);
        const text = shownText(s.text, cScope, s.ln);
        known('label', s.props, s.ln);
        const obj: any = { id, type: 'label', x, y, text };
        const size = propNum(s.props, 'size', s.ln, cScope);
        if (size != null) obj.fontSize = size;
        const anchor = s.props.get('anchor');
        if (anchor !== undefined) {
          if (
            anchor === true ||
            anchor.k !== 'id' ||
            !['start', 'middle', 'end'].includes(anchor.name)
          )
            throw new CompileError('anchor must be start, middle, or end', s.ln);
          obj.anchor = anchor.name;
        }
        if (s.props.has('tex')) obj.tex = true;
        applyCommon(obj, s.props, cScope, s.ln);
        ir.objects.push(obj);
        break;
      }

      case 'rect': {
        known('rect', s.props, s.ln);
        const id = evalId(s.id, cScope, s.ln);
        const [x, y] = lowerPairR(s.pos, cScope, s.ln);
        const w = propLowerR(s.props, 'w', cScope, s.ln);
        const h = propLowerR(s.props, 'h', cScope, s.ln);
        if (w == null || h == null) throw new CompileError('rect needs w: and h: props', s.ln);
        const obj: any = { id, type: 'rect', x, y, w, h };
        const rotate = propLowerR(s.props, 'rotate', cScope, s.ln);
        if (rotate != null) obj.rotate = rotate;
        const opacity = propNum(s.props, 'opacity', s.ln, cScope);
        if (opacity != null) obj.opacity = opacity;
        applyCommon(obj, s.props, cScope, s.ln);
        ir.objects.push(obj);
        break;
      }

      case 'circle': {
        known('circle', s.props, s.ln);
        const id = evalId(s.id, cScope, s.ln);
        const [x, y] = lowerPairR(s.center, cScope, s.ln);
        const r = propLowerR(s.props, 'r', cScope, s.ln);
        if (r == null) throw new CompileError('circle needs an r: prop', s.ln);
        const obj: any = { id, type: 'circle', x, y, r };
        const opacity = propNum(s.props, 'opacity', s.ln, cScope);
        if (opacity != null) obj.opacity = opacity;
        applyCommon(obj, s.props, cScope, s.ln);
        ir.objects.push(obj);
        break;
      }

      case 'polygon': {
        known('polygon', s.props, s.ln);
        const id = evalId(s.id, cScope, s.ln);
        const points = s.pts.map((pt) => {
          if (pt.k !== 'tuple' || pt.items.length < 2)
            throw new CompileError('polygon point must be (x, y)', s.ln);
          return [lowerR(pt.items[0], cScope, s.ln), lowerR(pt.items[1], cScope, s.ln)] as [
            string | number,
            string | number,
          ];
        });
        const obj: any = { id, type: 'polygon', points };
        const rotate = propLowerR(s.props, 'rotate', cScope, s.ln);
        if (rotate != null) obj.rotate = rotate;
        const opacity = propNum(s.props, 'opacity', s.ln, cScope);
        if (opacity != null) obj.opacity = opacity;
        applyCommon(obj, s.props, cScope, s.ln);
        ir.objects.push(obj);
        break;
      }

      case 'point3': {
        const id = evalId(s.id, cScope, s.ln);
        const [x, y, z] = lowerTripleR(s.pos, cScope, s.ln);
        const obj: any = { id, type: 'point3', x, y, z };
        const r = propNum(s.props, 'r', s.ln, cScope);
        if (r != null) obj.r = r;
        if (s.props.has('open')) obj.open = true;
        if (s.props.has('guides')) obj.guides = true;
        const label = propStr(s.props, 'label', cScope);
        if (label) obj.label = liveText(label, cScope, s.ln);
        const drag = s.props.get('drag');
        if (drag && drag !== true) {
          if (drag.k === 'arrow' && drag.from.k === 'call' && drag.from.fn === 'along')
            throw new CompileError(
              'along(...) drags a point on a plane. a point3 drags along x, y or z, or across xy, xz or yz',
              s.ln
            );
          if (drag.k !== 'arrow' || drag.from.k !== 'id' || !DRAG3_AXES.includes(drag.from.name))
            throw new CompileError(
              'a point3 drags along x, y or z, or across xy, xz or yz, like drag: x -> a or drag: xy -> (a, b)',
              s.ln
            );
          const axis = drag.from.name;
          const targets = drag.to.k === 'tuple' ? drag.to.items : [drag.to];
          if (targets.length !== axis.length)
            throw new CompileError(
              axis.length === 1
                ? `drag: ${axis} is one axis, so it moves one param, like drag: ${axis} -> a`
                : `drag: ${axis} is two axes, so it moves two params, like drag: ${axis} -> (a, b)`,
              s.ln
            );
          const [bind, bind2] = targets.map((t) => {
            const name = bindTo(t.k === 'id' ? t.name : ser(t, cScope), 'drag', s.ln);
            const type = ir.state[name].type;
            if (type !== 'number')
              throw new CompileError(
                `drag moves a number, but "${name}" is a ${type === 'boolean' ? 'bool' : 'choice'}`,
                s.ln
              );
            return name;
          });
          obj.draggable = { axis, bind, ...(bind2 && { bind2 }) };
          const snap = s.props.get('snap');
          if (snap && snap !== true) obj.draggable.snap = parseSnap(snap, s.ln);
        }
        applyCommon(obj, s.props, cScope, s.ln);
        ir.objects.push(obj);
        break;
      }

      case 'segment3': {
        const id = evalId(s.id, cScope, s.ln);
        const [x1, y1, z1] = lowerTripleR(s.from, cScope, s.ln);
        const [x2, y2, z2] = lowerTripleR(s.to, cScope, s.ln);
        const obj: any = { id, type: 'segment3', x1, y1, z1, x2, y2, z2 };
        if (s.props.has('arrow')) obj.arrow = true;
        const label = propStr(s.props, 'label', cScope);
        if (label) obj.label = liveText(label, cScope, s.ln);
        applyCommon(obj, s.props, cScope, s.ln);
        ir.objects.push(obj);
        break;
      }

      case 'polygon3': {
        const id = evalId(s.id, cScope, s.ln);
        const points = s.pts.map((pt) => lowerTripleR(pt, cScope, s.ln));
        const obj: any = { id, type: 'polygon3', points };
        const opacity = propNum(s.props, 'opacity', s.ln, cScope);
        if (opacity != null) obj.opacity = opacity;
        const fill = propStr(s.props, 'fill', cScope);
        if (fill) obj.fill = fill;
        applyCommon(obj, s.props, cScope, s.ln);
        ir.objects.push(obj);
        break;
      }

      case 'plane3': {
        const id = evalId(s.id, cScope, s.ln);
        const normal = s.props.get('normal');
        const through = s.props.get('through');
        if (!normal || normal === true)
          throw new CompileError('plane3 needs a normal: (a, b, c)', s.ln);
        if (!through || through === true)
          throw new CompileError('plane3 needs a through: (x, y, z) point on it', s.ln);
        const [nx, ny, nz] = lowerTripleR(normal, cScope, s.ln);
        if ([nx, ny, nz].every((v) => v === 0))
          throw new CompileError('plane3 normal cannot be the zero vector', s.ln);
        const obj: any = {
          id,
          type: 'plane3',
          nx,
          ny,
          nz,
          through: lowerTripleR(through, cScope, s.ln),
        };
        const size = propNum(s.props, 'size', s.ln, cScope);
        if (size != null) obj.size = size;
        const opacity = propNum(s.props, 'opacity', s.ln, cScope);
        if (opacity != null) obj.opacity = opacity;
        const fill = propStr(s.props, 'fill', cScope);
        if (fill) obj.fill = fill;
        const label = propStr(s.props, 'label', cScope);
        if (label) obj.label = liveText(label, cScope, s.ln);
        applyCommon(obj, s.props, cScope, s.ln);
        ir.objects.push(obj);
        break;
      }

      case 'label3': {
        const fixed = s.props.has('fixed');
        if (fixed && (s.at.k !== 'tuple' || s.at.items.length !== 2))
          throw new CompileError(
            'a fixed label3 sits at (u, v), fractions of the frame from its top-left corner',
            s.ln
          );
        const at: NumExpr[] = fixed
          ? lowerPairR(s.at, cScope, s.ln)
          : lowerTripleR(s.at, cScope, s.ln);
        if (fixed && at.some((f) => typeof f === 'number' && !(f >= 0 && f <= 1)))
          throw new CompileError('a fixed label3 takes fractions of the frame, from 0 to 1', s.ln);
        const [x, y, z] = at;
        const obj: any = {
          id: s.id ? evalId(s.id, cScope, s.ln) : `label3-${ir.objects.length}`,
          type: 'label3',
          x,
          y,
          ...(!fixed && { z }),
          ...(fixed && { fixed: true }),
          text:
            s.text.k === 'str'
              ? liveText(s.text.fstr ? evalFstr(s.text.v, cScope) : s.text.v, cScope, s.ln)
              : { parts: [asIR(lowerR(s.text, cScope, s.ln))] },
        };
        const fontSize = propNum(s.props, 'fontSize', s.ln, cScope);
        if (fontSize != null) obj.fontSize = fontSize;
        if (s.props.has('tex')) obj.tex = true;
        applyCommon(obj, s.props, cScope, s.ln);
        ir.objects.push(obj);
        break;
      }

      case 'arc3': {
        if (s.pts.length !== 3)
          throw new CompileError(
            'arc3 needs three points: [(ax, ay, az), (vx, vy, vz), (bx, by, bz)], the corner in the middle',
            s.ln
          );
        const id = evalId(s.id, cScope, s.ln);
        const [[ax, ay, az], [x, y, z], [bx, by, bz]] = s.pts.map((pt) =>
          lowerTripleR(pt, cScope, s.ln)
        );
        onlyProps(s.props, ['label', 'r', 'right', ...NOTE_PROPS], 'arc3', s.ln);
        const all = [ax, ay, az, x, y, z, bx, by, bz];
        if (all.every((n): n is number => typeof n === 'number')) {
          const [da, db] = [all.slice(0, 3), all.slice(6)].map((p) =>
            p.map((n, i) => n - all[3 + i])
          );
          const cross = [
            da[1] * db[2] - da[2] * db[1],
            da[2] * db[0] - da[0] * db[2],
            da[0] * db[1] - da[1] * db[0],
          ];
          if (!Math.hypot(...da) || !Math.hypot(...db))
            throw new CompileError(
              'arc3 has an arm with no length: a point sits on the corner',
              s.ln
            );
          if (Math.hypot(...cross) < 1e-9 * Math.hypot(...da) * Math.hypot(...db))
            throw new CompileError(
              'arc3 arms lie along one line, so they span no plane to draw the arc in',
              s.ln
            );
        }
        const obj: any = { id, type: 'arc3', ax, ay, az, x, y, z, bx, by, bz };
        const r = propLowerR(s.props, 'r', cScope, s.ln);
        if (r != null) {
          if (typeof r === 'number' && !(r > 0))
            throw new CompileError('arc3 r: must be a positive radius in scene units', s.ln);
          obj.r = r;
        }
        const label = propStr(s.props, 'label', cScope);
        if (label) obj.label = liveText(label, cScope, s.ln);
        if (s.props.has('right')) obj.right = true;
        applyCommon(obj, s.props, cScope, s.ln);
        ir.objects.push(obj);
        break;
      }

      case 'vector': {
        known('vector', s.props, s.ln);
        const id = evalId(s.id, cScope, s.ln);
        const [x1, y1] = lowerPairR(s.from, cScope, s.ln);
        const [x2, y2] = lowerPairR(s.to, cScope, s.ln);
        const obj: any = { id, type: 'vector', x1, y1, x2, y2 };
        applyCommon(obj, s.props, cScope, s.ln);
        ir.objects.push(obj);
        break;
      }

      case 'arc': {
        known('arc', s.props, s.ln);
        const id = evalId(s.id, cScope, s.ln);
        const [x, y] = lowerPairR(s.center, cScope, s.ln);
        const r = propLowerR(s.props, 'r', cScope, s.ln);
        const start = propLowerR(s.props, 'from', cScope, s.ln);
        const end = propLowerR(s.props, 'to', cScope, s.ln);
        if (r == null) throw new CompileError('arc needs an r: prop', s.ln);
        if (start == null || end == null)
          throw new CompileError('arc needs from: and to: props', s.ln);
        const obj: any = { id, type: 'arc', x, y, r, start, end };
        applyCommon(obj, s.props, cScope, s.ln);
        ir.objects.push(obj);
        break;
      }

      case 'span': {
        flatOnly(s.kind, s.ln);
        const id = evalId(s.id, cScope, s.ln);
        const [x1, y1] = lowerPairR(s.from, cScope, s.ln);
        const [x2, y2] = lowerPairR(s.to, cScope, s.ln);
        onlyProps(s.props, [...SPAN_PROPS[s.kind], ...NOTE_PROPS], s.kind, s.ln);
        const obj: any = { id, type: s.kind, x1, y1, x2, y2 };
        for (const key of ['label', 'run', 'rise']) {
          const text = propStr(s.props, key, cScope);
          if (text) obj[key] = liveText(text, cScope, s.ln);
        }
        for (const key of ['flip', 'over']) if (s.props.has(key)) obj[key] = true;
        for (const key of ['offset', 'pad', 'opacity']) {
          const n = propNum(s.props, key, s.ln, cScope);
          if (n != null) obj[key] = n;
        }
        applyCommon(obj, s.props, cScope, s.ln);
        ir.objects.push(obj);
        break;
      }

      case 'pointer': {
        flatOnly('callout', s.ln);
        const id = s.id ? evalId(s.id, cScope, s.ln) : `__note_${autoLabelId++}`;
        const [x, y] = lowerPairR(s.at, cScope, s.ln);
        const to = s.props.get('to');
        if (!to || to === true) throw new CompileError('callout needs a to: (x, y) point', s.ln);
        const [tx, ty] = lowerPairR(to, cScope, s.ln);
        onlyProps(s.props, ['to', 'size', ...NOTE_PROPS], 'callout', s.ln);
        const obj: any = { id, type: 'callout', x, y, tx, ty };
        obj.text = shownText(s.text, cScope, s.ln);
        const size = propNum(s.props, 'size', s.ln, cScope);
        if (size != null) obj.fontSize = size;
        applyCommon(obj, s.props, cScope, s.ln);
        ir.objects.push(obj);
        break;
      }

      case 'angle': {
        flatOnly('angle', s.ln);
        if (s.pts.length !== 3)
          throw new CompileError(
            'angle needs three points: [(ax, ay), (vx, vy), (bx, by)], the corner in the middle',
            s.ln
          );
        const id = evalId(s.id, cScope, s.ln);
        const [[ax, ay], [x, y], [bx, by]] = s.pts.map((pt) => lowerPairR(pt, cScope, s.ln));
        onlyProps(s.props, ['label', 'r', 'right', ...NOTE_PROPS], 'angle', s.ln);
        const obj: any = { id, type: 'angle', ax, ay, x, y, bx, by };
        const label = propStr(s.props, 'label', cScope);
        if (label) obj.label = liveText(label, cScope, s.ln);
        const r = propNum(s.props, 'r', s.ln, cScope);
        if (r != null) obj.r = r;
        if (s.props.has('right')) obj.right = true;
        applyCommon(obj, s.props, cScope, s.ln);
        ir.objects.push(obj);
        break;
      }

      case 'image': {
        known('image', s.props, s.ln);
        const id = evalId(s.id, cScope, s.ln);
        const [x, y] = lowerPairR(s.pos, cScope, s.ln);
        const w = propLowerR(s.props, 'w', cScope, s.ln);
        const h = propLowerR(s.props, 'h', cScope, s.ln);
        if (w == null || h == null) throw new CompileError('image needs w: and h: props', s.ln);
        const src = propStr(s.props, 'src', cScope);
        if (!src) throw new CompileError('image needs a src: prop', s.ln);
        if (!/^(https?:\/\/|data:image\/|\/)/i.test(src)) {
          throw new CompileError(
            'image src must be an http(s) URL, a data:image/ URI, or a root-relative path',
            s.ln
          );
        }
        const alt = propStr(s.props, 'alt', cScope);
        if (!alt) throw new CompileError('image needs an alt: prop — describe what it shows', s.ln);
        const obj: any = { id, type: 'image', x, y, w, h, src, alt };
        const opacity = propNum(s.props, 'opacity', s.ln, cScope);
        if (opacity != null) obj.opacity = opacity;
        applyCommon(obj, s.props, cScope, s.ln);
        ir.objects.push(obj);
        break;
      }

      case 'gas': {
        if (circuit || ir.space?.type !== 'plane')
          throw new CompileError('a gas only works inside a scene plane', s.ln);
        const loop = s.kind === 'loop';
        onlyProps(s.props, loop ? [...GAS_PROPS, 'width', 'gap', 'open'] : GAS_PROPS, 'gas', s.ln);
        const num = (key: string, fallback: number) =>
          propNum(s.props, key, s.ln, cScope) ?? fallback;
        const cond = (key: string) => {
          const e = s.props.get(key);
          return e && e !== true ? asIR(lowerR(e, cScope, s.ln)) : undefined;
        };
        const pair = (e?: Expr): [number, number] => {
          if (e?.k !== 'tuple' || e.items.length !== 2)
            throw new CompileError('a gas point is (x, y)', s.ln);
          return [cNum(e.items[0], cScope, s.ln), cNum(e.items[1], cScope, s.ln)];
        };
        const id = evalId(s.id, cScope, s.ln);
        const obj: any = { id, type: 'gas', cuts: [] };
        let across: number;
        if (loop) {
          if (s.path?.k !== 'list' || s.path.items.length < 3)
            throw new CompileError('a gas loop needs a list of at least 3 points', s.ln);
          obj.path = s.path.items.map(pair);
          across = num('width', 0);
          if (!(across > 0))
            throw new CompileError('a gas loop needs width:, how thick the wire is', s.ln);
          obj.width = across;
          if (s.props.has('gap')) {
            const gap = num('gap', -1);
            if (!Number.isInteger(gap) || gap < 0 || gap >= obj.path.length)
              throw new CompileError(`gap: is a segment from 0 to ${obj.path.length - 1}`, s.ln);
            obj.gap = gap;
          }
          if (s.props.has('open') && obj.gap === undefined)
            throw new CompileError('open: needs a gap: to open', s.ln);
          const open = cond('open');
          if (open) obj.open = open;
        } else {
          obj.from = pair(s.from);
          obj.to = pair(s.to);
          across = Math.abs(obj.to[1] - obj.from[1]);
          if (!(across > 0) || obj.from[0] === obj.to[0])
            throw new CompileError('a gas band needs two opposite corners', s.ln);
        }
        const seed = s.props.get('seed');
        obj.seed =
          seed && seed !== true
            ? seed.k === 'str'
              ? propStr(s.props, 'seed', cScope)
              : String(cNum(seed, cScope, s.ln))
            : id;
        obj.count = num('count', 50);
        if (!Number.isInteger(obj.count) || obj.count < 1)
          throw new CompileError('count: is a whole number of electrons', s.ln);
        obj.speed = num('speed', loop ? 3 : 0.867 * across);
        obj.free = num('free', 0.35);
        obj.r = num('r', loop ? 6 : 10);
        obj.lattice = num('lattice', loop ? 0 : 1);
        obj.push = num('push', 0.2);
        for (const [key, v] of [
          ['speed', obj.speed],
          ['free', obj.free],
          ['r', obj.r],
        ] as const)
          if (!(v > 0)) throw new CompileError(`${key}: must be more than 0`, s.ln);
        if (obj.lattice < 0) throw new CompileError('lattice: cannot be negative', s.ln);
        for (const key of ['electrons', 'run', 'drift', 'mark'] as const) {
          const c = cond(key);
          if (c) obj[key] = c;
        }
        const show = cond('show');
        if (show) obj.visibleIf = show;
        ir.objects.push(obj);
        break;
      }

      case 'cut': {
        if (circuit || ir.space?.type !== 'plane')
          throw new CompileError('a cut only works inside a scene plane', s.ln);
        onlyProps(s.props, ['show', 'count'], 'cut', s.ln);
        const show = s.props.get('show');
        const count = s.props.get('count');
        cuts.push({
          id: evalId(s.id, cScope, s.ln),
          gas: evalId(s.gasId, cScope, s.ln),
          x: cNum(s.at, cScope, s.ln),
          ...(show && show !== true && { show: asIR(lowerR(show, cScope, s.ln)) }),
          ...(count && count !== true && { count: asIR(lowerR(count, cScope, s.ln)) }),
          ln: s.ln,
        });
        break;
      }

      case 'part': {
        if (!circuit) throw new CompileError(`${s.kind} only works inside a scene circuit`, s.ln);
        if (repeatVars.length)
          throw new CompileError(
            `a ${s.kind} can't go inside repeat; use for, which builds the parts once`,
            s.ln
          );
        const label = propStr(s.props, 'label', cScope);
        const text = label ? liveText(label, cScope, s.ln) : undefined;
        inPart = true;
        try {
          emitPart(s, cScope, text);
        } finally {
          inPart = false;
        }
        break;
      }

      case 'slider': {
        onlyProps(s.props, ['label', 'min', 'max', 'step'], 'slider', s.ln);
        const ctrl: any = { as: 'slider', bind: bindTo(s.bind, 'slider', s.ln) };
        const label = propStr(s.props, 'label', cScope);
        if (label) ctrl.label = label;
        const min = propNum(s.props, 'min', s.ln, cScope);
        const max = propNum(s.props, 'max', s.ln, cScope);
        const step = propNum(s.props, 'step', s.ln, cScope);
        if (min != null) ctrl.min = min;
        if (max != null) ctrl.max = max;
        if (step != null) ctrl.step = step;
        ir.controls.push(ctrl);
        break;
      }

      case 'toggle': {
        onlyProps(s.props, ['label'], 'toggle', s.ln);
        const ctrl: any = { as: 'toggle', bind: bindTo(s.bind, 'toggle', s.ln) };
        const label = propStr(s.props, 'label', cScope);
        if (label) ctrl.label = label;
        ir.controls.push(ctrl);
        break;
      }

      case 'stepper': {
        onlyProps(s.props, ['label', 'step'], 'stepper', s.ln);
        const ctrl: any = { as: 'stepper', bind: bindTo(s.bind, 'stepper', s.ln) };
        const label = propStr(s.props, 'label', cScope);
        const step = propNum(s.props, 'step', s.ln, cScope);
        if (label) ctrl.label = label;
        if (step != null) ctrl.step = step;
        ir.controls.push(ctrl);
        break;
      }

      case 'picker': {
        onlyProps(s.props, ['label', 'labels'], 'picker', s.ln);
        const bind = bindTo(s.bind, 'picker', s.ln);
        const choice = ir.state[bind];
        if (choice.type !== 'enum') {
          throw new CompileError(`picker binds "${bind}" but it isn't a choice state`, s.ln);
        }
        const ctrl: any = { as: 'picker', bind };
        const label = propStr(s.props, 'label', cScope);
        if (label) ctrl.label = label;
        const labels = s.props.get('labels');
        if (labels !== undefined) {
          const texts =
            labels !== true && labels.k === 'list'
              ? labels.items.map((e) => (e.k === 'str' && e.v.trim() ? e.v : null))
              : [];
          if (texts.length !== choice.options.length || texts.includes(null))
            throw new CompileError(
              `labels: needs one string for each of the ${choice.options.length} options of "${bind}", in order`,
              s.ln
            );
          ctrl.labels = texts;
        }
        ir.controls.push(ctrl);
        break;
      }

      case 'button': {
        onlyProps(s.props, ['set', 'step', 'animate', 'toggle', 'dur', 'ease'], 'button', s.ln);
        const ctrl: any = { as: 'button', label: s.label };
        const set = propDict(s.props, 'set', s.ln);
        const step = propDict(s.props, 'step', s.ln);
        const animate = propDict(s.props, 'animate', s.ln);
        const toggle = propStr(s.props, 'toggle', cScope);
        const dur = propNum(s.props, 'dur', s.ln, cScope);
        const ease = propStr(s.props, 'ease', cScope);
        for (const d of [set, step, animate]) {
          if (d) Object.keys(d).forEach((k) => bindTo(k, 'button', s.ln));
        }
        if (set) ctrl.set = set;
        if (step) ctrl.step = step;
        if (animate) ctrl.animate = animate;
        if (toggle) ctrl.toggle = bindTo(toggle, 'button toggle', s.ln);
        if (dur != null) ctrl.duration = dur;
        if (ease) ctrl.ease = ease;
        ir.controls.push(ctrl);
        break;
      }

      case 'morph': {
        const by = s.props.get('by');
        if (!by || by === true) throw new CompileError('morph needs by: <param from 0 to 1>', s.ln);
        morphs.push({ from: s.from, to: s.to, by: asIR(lowerR(by, cScope, s.ln)), ln: s.ln });
        break;
      }

      case 'step': {
        onlyProps(
          s.props,
          ['set', 'animate', 'dur', 'ease', 'hint', 'wait', 'indicate', 'focus', 'surround'],
          'step',
          s.ln
        );
        const obj: any = {};
        if (s.narrate) obj.narrate = s.narrate;
        const set = propDict(s.props, 'set', s.ln);
        const animate = propDict(s.props, 'animate', s.ln);
        for (const d of [set, animate]) {
          if (d) Object.keys(d).forEach((k) => bindTo(k, 'step', s.ln));
        }
        const dur = propNum(s.props, 'dur', s.ln, cScope);
        const ease = propStr(s.props, 'ease', cScope);
        const hint = propStr(s.props, 'hint', cScope);
        const wait = s.props.get('wait');
        if (wait && wait !== true) {
          obj.wait = asIR(lowerR(wait, cScope, s.ln));
          const clock = clockRead(obj.wait, ir.state);
          if (clock)
            throw new CompileError(
              `wait: holds the step until the student does something, and "${clock}" is a clock, so time alone would pass it. wait on a param the student moves`,
              s.ln
            );
        }
        for (const key of ['indicate', 'focus', 'surround'] as const) {
          const v = s.props.get(key);
          if (v === undefined) continue;
          const ids = v !== true && v.k === 'list' ? v.items : v !== true ? [v] : [];
          const names = ids.map((e) => {
            if (e.k === 'id') return e.name;
            if (e.k === 'str') return e.v;
            throw new CompileError(`${key}: takes object ids`, s.ln);
          });
          if (!names.length) throw new CompileError(`${key}: takes object ids`, s.ln);
          obj[key] = names;
          attention.push({ ids: names, key, ln: s.ln });
        }
        if (set) obj.set = set;
        if (animate) obj.animate = animate;
        if (dur != null) obj.duration = dur;
        if (ease) obj.ease = ease;
        if (hint) obj.hint = hint;
        ir.timeline.push(obj);
        break;
      }
    }
  }

  run(stmts, {});
  if (link.stateOnly) return ir;
  if (circuit) checkCircuit(ir, derivedRefs, partLines);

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
    if (a.x !== undefined && b.x !== undefined && a.y !== undefined && b.y !== undefined) {
      const [ax, ay, bx, by] = [a.x, a.y, b.x, b.y].map(asIR);
      const lerp = (p: ExprIR, q: ExprIR): ExprIR => ({
        k: 'bin',
        op: '+',
        l: p,
        r: { k: 'bin', op: '*', l: { k: 'bin', op: '-', l: q, r: p }, r: m.by },
      });
      a.x = lerp(ax, bx);
      a.y = lerp(ay, by);
      b.x = lerp(ax, bx);
      b.y = lerp(ay, by);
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

const CIRCUIT_NAME = /^([IVP]_\w+|Req|short)$/;

function isClock(def: SceneIR['state'][string] | undefined): boolean {
  return def?.type === 'number' && def.clock !== undefined;
}

function clockRead(e: ExprIR, state: SceneIR['state']): string | undefined {
  return irNames(e).find((name) => isClock(state[name]));
}

function describePart(p: PartIR): string {
  if (!isAutoId(p.id)) return `${p.kind} ${p.id}`;
  return `the ${p.kind} from (${p.from.join(', ')}) to (${p.to.join(', ')})`;
}

function strictlyInside(pt: number[], a: number[], b: number[]): boolean {
  const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
  const [px, py] = [pt[0] - a[0], pt[1] - a[1]];
  const len2 = dx * dx + dy * dy;
  if (Math.abs(dx * py - dy * px) > 1e-9 * Math.sqrt(len2)) return false;
  const t = (px * dx + py * dy) / len2;
  return t > 1e-9 && t < 1 - 1e-9;
}

function irNames(e: ExprIR): string[] {
  if (e.k === 'id') return [e.name];
  if (e.k === 'un') return irNames(e.e);
  if (e.k === 'bin') return [...irNames(e.l), ...irNames(e.r)];
  if (e.k === 'call') return e.args.flatMap(irNames);
  return [];
}

function neverTogether(p: PartIR, q: PartIR, state: SceneIR['state']): boolean {
  const [a, b] = [p.visibleIf, q.visibleIf];
  if (!a || !b || typeof a === 'string' || typeof b === 'string') return false;
  const names = [...new Set([...irNames(a), ...irNames(b)])];
  if (names.length > 8 || names.some((n) => state[n]?.type !== 'boolean')) return false;
  for (let mask = 0; mask < 1 << names.length; mask++) {
    const scope = Object.fromEntries(names.map((n, i) => [n, Boolean(mask & (1 << i))]));
    try {
      if (evalExpr(a, scope as never) && evalExpr(b, scope as never)) return false;
    } catch {
      return false;
    }
  }
  return true;
}

function checkCircuit(
  ir: { state: SceneIR['state']; objects: SceneObject[] },
  refs: { name: string; ln: number }[],
  lines: Map<object, number>
) {
  const parts = ir.objects.filter(isPart);
  const ln = (p: PartIR) => lines.get(p);
  if (!parts.some((p) => p.kind === 'battery'))
    throw new CompileError('a circuit needs a battery', parts.length ? ln(parts[0]) : undefined);
  const seen = new Set<string>();
  for (const p of parts) {
    if (isAutoId(p.id)) continue;
    if (seen.has(p.id)) throw new CompileError(`two parts are called "${p.id}"`, ln(p));
    seen.add(p.id);
  }
  const names = circuitNames(ir.objects);
  for (const n of names)
    if (n in ir.state)
      throw new CompileError(`"${n}" is worked out from the circuit, so it can't also be state`);
  for (const r of refs)
    if (!names.includes(r.name))
      throw new CompileError(
        `"${r.name}" is not defined here${suggest(r.name, [...names, ...Object.keys(ir.state)])}`,
        r.ln
      );

  const segs = parts.filter((p) => p.kind !== 'node');
  const ends = new Map<string, number>();
  for (const p of segs)
    for (const pt of [p.from, p.to]) ends.set(nodeKey(pt), (ends.get(nodeKey(pt)) ?? 0) + 1);
  for (const p of parts) {
    if (p.kind === 'node') {
      if (!ends.has(nodeKey(p.from)))
        throw new CompileError(
          `node ${p.id} at (${p.from.join(', ')}) is not where any parts meet`,
          ln(p)
        );
      continue;
    }
    for (const pt of [p.from, p.to]) {
      const through = segs.find(
        (q) => q !== p && !neverTogether(p, q, ir.state) && strictlyInside(pt, q.from, q.to)
      );
      if (through)
        throw new CompileError(
          `${describePart(p)} ends at (${pt.join(', ')}), in the middle of ${describePart(through)}; split that at (${pt.join(', ')}) so they join`,
          ln(p)
        );
      if (ends.get(nodeKey(pt)) === 1)
        throw new CompileError(`${describePart(p)} has a loose end at (${pt.join(', ')})`, ln(p));
    }
  }
}

function checkAttention(attention: Attention[], objects: { id: string }[]) {
  const objectIds = objects.map((o) => o.id);
  for (const a of attention) {
    for (const id of a.ids) {
      if (!objectIds.includes(id))
        throw new CompileError(`${a.key}: no object "${id}"${suggest(id, objectIds)}`, a.ln);
    }
  }
}

// --- lesson emission --------------------------------------------------------

export function slideIdFor(props: PropMap, title: string, index: number): string {
  return pStr(props, 'id') || slug(title) || `slide-${index + 1}`;
}

function slug(s: string): string {
  return s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

function pStr(props: PropMap, key: string): string | undefined {
  const v = props.get(key);
  if (v && v !== true && v.k === 'str') return v.v;
  return undefined;
}

function pBool(props: PropMap, key: string): boolean | undefined {
  const v = props.get(key);
  if (v === true) return true;
  if (v && v.k === 'bool') return v.v;
  return undefined;
}

function pIdOrStr(props: PropMap, key: string): string | undefined {
  const v = props.get(key);
  if (!v || v === true) return undefined;
  if (v.k === 'id') return v.name;
  if (v.k === 'str') return v.v;
  return undefined;
}

function pEnum<T extends string>(
  props: PropMap,
  key: string,
  allowed: readonly T[],
  ln: number
): T | undefined {
  const v = pStr(props, key);
  if (v === undefined) return undefined;
  if (!allowed.includes(v as T)) {
    throw new CompileError(
      `${key} must be one of ${allowed.join(', ')}, got "${v}"${suggest(v, allowed)}`,
      ln
    );
  }
  return v as T;
}

function pBeat(props: PropMap, ln: number): (typeof SLIDE_BEATS)[number] | undefined {
  const v = props.get('beat');
  if (v === undefined) return undefined;
  const name = v !== true && v.k === 'id' ? v.name : v !== true && v.k === 'str' ? v.v : null;
  if (name == null || !SLIDE_BEATS.includes(name as never)) {
    throw new CompileError(
      `beat: must be one of ${SLIDE_BEATS.join(', ')}${name ? `, got "${name}"${suggest(name, SLIDE_BEATS)}` : ''}`,
      ln
    );
  }
  return name as (typeof SLIDE_BEATS)[number];
}

function pStrList(props: PropMap, key: string): string[] | undefined {
  const v = props.get(key);
  if (v && v !== true && v.k === 'list') {
    return v.items.map((e) => (e.k === 'str' ? e.v : ''));
  }
  return undefined;
}

export const MAX_DETOUR_SLIDES = 3;

const branchIR = (b: Branch) => ({ slide: b.slide, ...(b.retry && { retry: true }) });

function emitQuiz(s: Extract<Stmt, { k: 'quiz' }>) {
  if (!s.common.ask) throw new CompileError('quiz needs an ask "..."', s.ln);
  const correct = s.options.findIndex((o) => o.correct);
  if (correct < 0) throw new CompileError('quiz needs a * correct option', s.ln);
  const starCount = s.options.filter((o) => o.correct).length;
  if (starCount > 1) {
    throw new CompileError(
      `quiz has ${starCount} options marked *, but a quiz takes exactly one correct answer`,
      s.ln
    );
  }
  const seen = new Set<string>();
  for (const o of s.options) {
    if (seen.has(o.text)) {
      throw new CompileError(
        `quiz lists "${o.text}" twice, so the learner can't tell them apart`,
        s.ln
      );
    }
    seen.add(o.text);
  }
  return {
    kind: 'quiz' as const,
    prompt: s.common.ask,
    options: s.options.map((o) => {
      if (o.correct && o.onwrong)
        throw new CompileError(`the correct option "${o.text}" can't have an onwrong:`, s.ln);
      return {
        text: o.text,
        ...(o.why && { why: o.why }),
        ...(o.onwrong && { onwrong: branchIR(o.onwrong) }),
        ...(o.value && { value: cNum(o.value, {}, s.ln) }),
      };
    }),
    correct,
    hints: s.common.hints,
    ...(s.common.explanation && { explanation: s.common.explanation }),
    ...(s.common.skill && { skill: s.common.skill }),
    ...(s.common.onwrong && {
      onwrong: {
        slide: s.common.onwrong.slide,
        ...(s.common.onwrong.retry && { retry: true }),
      },
    }),
  };
}

export const MAX_VARIANTS = 2000;

function varyValues(v: { name: string; values: Expr; ln: number }): number[] {
  const e = v.values;
  if (e.k === 'list') return e.items.map((it) => cNum(it, {}, v.ln));
  if (e.k === 'call' && e.fn === 'range' && (e.args.length === 2 || e.args.length === 3)) {
    const [lo, hi, step] = e.args.map((a) => cNum(a, {}, v.ln));
    const by = step ?? 1;
    if (!(by > 0)) throw new CompileError(`vary ${v.name}: the step must be positive`, v.ln);
    const out: number[] = [];
    for (let x = lo; x < hi - 1e-9 && out.length <= MAX_VARIANTS; x += by)
      out.push(Number(x.toFixed(9)));
    return out;
  }
  throw new CompileError(`vary ${v.name} in range(start, end) or in [a, b, c]`, v.ln);
}

// `tolerance: 0.05` is a distance, `tolerance: 2%` a share of the answer, which
// is the only kind that fits an answer like 2.5e20 or one that varies in size.
// the percent form carries no distance at all
function numericTolerance(s: Extract<Stmt, { k: 'numeric' }>) {
  if (s.relTolerance !== null) {
    if (!(s.relTolerance > 0 && s.relTolerance < 1))
      throw new CompileError('a tolerance in percent is above 0% and under 100%', s.ln);
    return { tolerance: 0, relTolerance: s.relTolerance };
  }
  const tolerance = s.tolerance ? cNum(s.tolerance, {}, s.ln) : 1e-6;
  if (tolerance < 0) throw new CompileError('tolerance must not be negative', s.ln);
  return { tolerance };
}

function wrongForm(w: { expr: string; ln: number }, taken = new Set<string>()): ExprIR {
  const e = parseTypedExpr(w.expr);
  if (!e)
    throw new CompileError(
      `wrong expr "${w.expr}" doesn't read as an expression; write it the way a student types it, like "6 + h"`,
      w.ln
    );
  const names = [...exprNames(e)];
  if (!names.length)
    throw new CompileError(
      `wrong expr "${w.expr}" has no letter in it, so write it as a plain wrong <value>`,
      w.ln
    );
  const clash = names.find((n) => taken.has(n));
  if (clash)
    throw new CompileError(
      `wrong expr "${w.expr}" uses ${clash}, which is a vary name, and the student only ever sees its number`,
      w.ln
    );
  return e;
}

function emitVaryingNumeric(s: Extract<Stmt, { k: 'numeric' }>) {
  const names = new Set<string>();
  const vary = s.vary.map((v) => {
    if (names.has(v.name)) throw new CompileError(`vary ${v.name} is declared twice`, v.ln);
    if (v.name in CONSTS || v.name in BUILTINS)
      throw new CompileError(`vary ${v.name}: that name is taken`, v.ln);
    names.add(v.name);
    const values = varyValues(v);
    if (!values.length) throw new CompileError(`vary ${v.name} has no values`, v.ln);
    return { name: v.name, values };
  });
  const total = vary.reduce((n, v) => n * v.values.length, 1);
  if (total > MAX_VARIANTS)
    throw new CompileError(
      `${total} combinations of vary is too many (at most ${MAX_VARIANTS})`,
      s.ln
    );

  const tol = numericTolerance(s);
  const near = (a: number, b: number) => withinTolerance(a, b, tol);
  const answerExprs = s.answers.map((a) => asIR(foldIR(lowerTree(a, {}))));
  const wrongExprs = s.wrong.map((w) =>
    'expr' in w ? wrongForm(w, names) : asIR(foldIR(lowerTree(w.value, {})))
  );
  const expectExpr = s.common.expect && asIR(foldIR(lowerTree(s.common.expect.expr, {})));

  const at = (e: ExprIR, scope: Record<string, number>, ln: number, what: string) => {
    let v: Value;
    try {
      v = evalExpr(e, scope);
    } catch (err) {
      if (err instanceof ExprError) throw new CompileError(`${what}: ${err.message}`, ln);
      throw err;
    }
    if (typeof v !== 'number' || !Number.isFinite(v)) {
      const where = Object.entries(scope)
        .map(([k, n]) => `${k} = ${n}`)
        .join(', ');
      throw new CompileError(`${what} is not a number when ${where}`, ln);
    }
    return v;
  };

  let first: number[] = [];
  for (let i = 0; i < total; i++) {
    const scope = variantScope(vary, i);
    const where = Object.entries(scope)
      .map(([k, n]) => `${k} = ${n}`)
      .join(', ');
    const answers = answerExprs.map((e) => at(e, scope, s.ln, 'answer'));
    if (i === 0) first = answers;
    if (expectExpr) {
      const expected = at(expectExpr, scope, s.common.expect!.ln, 'expect:');
      if (!answers.some((a) => near(a, expected)))
        throw new CompileError(
          `expect: works out to ${expected} when ${where}, but the answer is ${answers.join(' or ')}`,
          s.common.expect!.ln
        );
    }
    const seen: number[] = [];
    s.wrong.forEach((w, j) => {
      if ('expr' in w) return;
      const value = at(wrongExprs[j], scope, w.ln, 'wrong');
      if (answers.some((a) => near(a, value)))
        throw new CompileError(`wrong ${value} is also a right answer when ${where}`, w.ln);
      if (seen.some((v) => near(v, value)))
        throw new CompileError(`two wrong lines both mean ${value} when ${where}`, w.ln);
      seen.push(value);
    });
  }

  return {
    kind: 'numeric' as const,
    prompt: s.common.ask,
    answers: first,
    answerExprs,
    vary,
    ...tol,
    ...(s.wrong.length && {
      wrong: s.wrong.map((w, j) => ({
        ...('expr' in w
          ? { expr: wrongExprs[j] }
          : {
              value: at(wrongExprs[j], variantScope(vary, 0), w.ln, 'wrong'),
              valueExpr: wrongExprs[j],
            }),
        ...(w.why && { why: w.why }),
        ...(w.onwrong && { onwrong: branchIR(w.onwrong) }),
      })),
    }),
    ...(s.unit && { unit: s.unit }),
    hints: s.common.hints,
    ...(s.common.explanation && { explanation: s.common.explanation }),
    ...(s.common.skill && { skill: s.common.skill }),
    ...(s.common.onwrong && { onwrong: branchIR(s.common.onwrong) }),
  };
}

function emitNumeric(s: Extract<Stmt, { k: 'numeric' }>) {
  if (!s.common.ask) throw new CompileError('numeric needs an ask "..."', s.ln);
  if (!s.answers.length) throw new CompileError('numeric needs an answer: <number>', s.ln);
  if (s.vary.length) return emitVaryingNumeric(s);
  // answers/tolerance fold to constants at compile time (e.g. 64/3, sqrt(2))
  const answers = s.answers.map((a) => cNum(a, {}, s.ln));
  const tol = numericTolerance(s);

  if (s.common.expect) {
    const { expr, ln } = s.common.expect;
    const expected = cNum(expr, {}, ln);
    if (!Number.isFinite(expected)) {
      throw new CompileError(`expect: worked out to ${expected}, which can't be an answer`, ln);
    }
    if (!answers.some((a) => withinTolerance(expected, a, tol))) {
      throw new CompileError(
        `expect: works out to ${expected}, but the answer is ${answers.join(' or ')}, so one of them is wrong`,
        ln
      );
    }
  }
  const wrong = s.wrong.map((w) => {
    const note = {
      ...(w.why && { why: w.why }),
      ...(w.onwrong && { onwrong: branchIR(w.onwrong) }),
    };
    if ('expr' in w) return { expr: wrongForm(w), ...note };
    const value = cNum(w.value, {}, w.ln);
    if (answers.some((a) => withinTolerance(value, a, tol)))
      throw new CompileError(`wrong ${value} is also a right answer`, w.ln);
    return { value, ...note };
  });
  return {
    kind: 'numeric' as const,
    prompt: s.common.ask,
    answers,
    ...tol,
    ...(wrong.length && { wrong }),
    ...(s.unit && { unit: s.unit }),
    hints: s.common.hints,
    ...(s.common.explanation && { explanation: s.common.explanation }),
    ...(s.common.skill && { skill: s.common.skill }),
    ...(s.common.onwrong && {
      onwrong: {
        slide: s.common.onwrong.slide,
        ...(s.common.onwrong.retry && { retry: true }),
      },
    }),
  };
}

function emitBuild(s: Extract<Stmt, { k: 'build' }>) {
  if (!s.common.ask) throw new CompileError('build needs an ask "..."', s.ln);
  if (!s.bank.length) throw new CompileError('build needs a bank: [...]', s.ln);
  if (!s.answers.length) throw new CompileError('build needs an answer: [...]', s.ln);
  const bank = s.bank.map((label) => ({
    id: label,
    label,
    kind: /^[a-zA-Z0-9]/.test(label.replace(/\$/g, ''))
      ? ('operand' as const)
      : ('operator' as const),
  }));

  let template: TemplateSeg[] | null = null;
  let slots = s.slots ?? s.answers[0].length;
  if (s.template !== null) {
    template = splitTemplate(s.template, s.ln);
    const templateSlots = countSlots(template);
    if (templateSlots === 0) {
      throw new CompileError(
        'template has no slots — mark each blank with ___ (three or more underscores) outside any $...$ span',
        s.ln
      );
    }
    if (s.slots !== null && s.slots !== templateSlots) {
      throw new CompileError(
        `slots: ${s.slots} disagrees with the template, which has ${templateSlots} — drop slots: and let the template decide`,
        s.ln
      );
    }
    slots = templateSlots;
  }

  const misses = s.misses.map((m) => {
    if (!s.bank.includes(m.token))
      throw new CompileError(
        `miss "${m.token}": that token isn't in the bank${suggest(m.token, s.bank)}`,
        m.ln
      );
    if (s.answers.some((a) => a.includes(m.token)))
      throw new CompileError(
        `miss "${m.token}": that token is part of an accepted answer, so placing it isn't a mistake`,
        m.ln
      );
    return { token: m.token, why: m.why };
  });

  return {
    kind: 'build' as const,
    prompt: s.common.ask,
    bank,
    answers: s.answers,
    slots,
    ...(template && { template }),
    ...(s.reusable && { reusable: true }),
    ...(misses.length && { misses }),
    hints: s.common.hints,
    ...(s.common.explanation && { explanation: s.common.explanation }),
    ...(s.common.skill && { skill: s.common.skill }),
    ...(s.common.onwrong && {
      onwrong: {
        slide: s.common.onwrong.slide,
        ...(s.common.onwrong.retry && { retry: true }),
      },
    }),
  };
}

function emitHotspot(s: Extract<Stmt, { k: 'hotspot' }>) {
  if (!s.common.ask) throw new CompileError('hotspot needs an ask "..."', s.ln);
  if (!s.target) throw new CompileError('hotspot needs a target rect/circle', s.ln);
  const t = s.target;
  if (t.pos.k !== 'tuple' || t.pos.items.length < 2) {
    throw new CompileError('target needs a (x, y) position', s.ln);
  }
  const x = cNum(t.pos.items[0], {}, s.ln);
  const y = cNum(t.pos.items[1], {}, s.ln);

  let target:
    | { kind: 'rect'; x: number; y: number; w: number; h: number }
    | { kind: 'circle'; x: number; y: number; r: number };
  if (t.kind === 'rect') {
    const w = t.props.get('w');
    const h = t.props.get('h');
    if (!w || w === true || !h || h === true) {
      throw new CompileError('target rect needs w: and h: props', s.ln);
    }
    target = { kind: 'rect', x, y, w: cNum(w, {}, s.ln), h: cNum(h, {}, s.ln) };
  } else {
    const r = t.props.get('r');
    if (!r || r === true) throw new CompileError('target circle needs an r: prop', s.ln);
    target = { kind: 'circle', x, y, r: cNum(r, {}, s.ln) };
  }

  return {
    kind: 'hotspot' as const,
    prompt: s.common.ask,
    target,
    ...(s.miss && { miss: s.miss }),
    hints: s.common.hints,
    ...(s.common.explanation && { explanation: s.common.explanation }),
    ...(s.common.skill && { skill: s.common.skill }),
    ...(s.common.onwrong && {
      onwrong: {
        slide: s.common.onwrong.slide,
        ...(s.common.onwrong.retry && { retry: true }),
      },
    }),
  };
}

function tuplePair(e: Expr, ln: number, what: string): [number, number] {
  if (e.k !== 'tuple' || e.items.length < 2) throw new CompileError(`${what} needs a (x, y)`, ln);
  return [cNum(e.items[0], {}, ln), cNum(e.items[1], {}, ln)];
}

function emitFollows(
  expr: Expr,
  overExpr: Expr | null,
  targets: [number, number][],
  ln: number
): { expr: ExprIR; over: [number, number] } {
  let over: [number, number];
  if (overExpr) {
    if (overExpr.k !== 'list' || overExpr.items.length !== 2)
      throw new CompileError('over: needs [start, end]', ln);
    over = [cNum(overExpr.items[0], {}, ln), cNum(overExpr.items[1], {}, ln)];
  } else if (targets.length >= 2) {
    const xs = targets.map((t) => t[0]);
    over = [Math.min(...xs), Math.max(...xs)];
  } else {
    throw new CompileError('follows: needs an over: [start, end] to check it on', ln);
  }
  if (!(over[1] > over[0])) throw new CompileError('over: end must be bigger than start', ln);

  const tree = asIR(foldIR(lowerTree(expr, {})));
  let finite = 0;
  for (let i = 0; i <= 20; i++) {
    const x = over[0] + ((over[1] - over[0]) * i) / 20;
    let y: Value;
    try {
      y = evalExpr(tree, { x });
    } catch (e) {
      if (e instanceof ExprError) throw new CompileError(`follows: ${e.message}`, ln);
      throw e;
    }
    if (typeof y !== 'number') throw new CompileError('follows: must be a number in x', ln);
    if (Number.isFinite(y)) finite++;
  }
  if (finite < 18) throw new CompileError('follows: is undefined over most of over:', ln);
  return { expr: tree, over };
}

function emitSketch(s: Extract<Stmt, { k: 'sketch' }>) {
  if (!s.common.ask) throw new CompileError('sketch needs an ask "..."', s.ln);
  if (s.overlay && s.mode !== 'curve')
    throw new CompileError('overlay only works on sketch curve', s.ln);
  if (s.overlay && !s.follows)
    throw new CompileError('overlay needs a follows: so it knows which curve to draw', s.ln);

  if (s.mode === 'line') {
    if (!s.through) throw new CompileError('sketch line needs a through (x, y) point', s.ln);
    if (!s.slope) throw new CompileError('sketch line needs a slope: <n>', s.ln);
    const through = tuplePair(s.through, s.ln, 'through');
    const slope = cNum(s.slope, {}, s.ln);
    const tol = s.tol ? cNum(s.tol, {}, s.ln) : 0.4;
    const slopeTol = s.slopeTol ? cNum(s.slopeTol, {}, s.ln) : 0.5;
    if (tol < 0 || slopeTol < 0) throw new CompileError('tolerance must not be negative', s.ln);
    return {
      kind: 'sketch' as const,
      mode: 'line' as const,
      prompt: s.common.ask,
      through,
      slope,
      tol,
      slopeTol,
      hints: s.common.hints,
      ...(s.common.explanation && { explanation: s.common.explanation }),
      ...(s.common.skill && { skill: s.common.skill }),
      ...(s.common.onwrong && {
        onwrong: {
          slide: s.common.onwrong.slide,
          ...(s.common.onwrong.retry && { retry: true }),
        },
      }),
    };
  }

  if ((s.follows || s.over) && s.mode !== 'curve')
    throw new CompileError('follows: and over: only work on sketch curve', s.ln);
  if (!s.near.length && !s.follows) {
    throw new CompileError(`sketch ${s.mode} needs at least one near (x, y)`, s.ln);
  }
  const targets = s.near.map((t) => tuplePair(t, s.ln, 'near'));
  const tol = s.tol ? cNum(s.tol, {}, s.ln) : s.mode === 'curve' ? 0.5 : 0.4;
  if (tol < 0) throw new CompileError('tolerance must not be negative', s.ln);
  const follows = s.follows ? emitFollows(s.follows, s.over, targets, s.ln) : null;
  return {
    kind: 'sketch' as const,
    mode: s.mode,
    prompt: s.common.ask,
    targets,
    ...(follows && { follows: follows.expr, over: follows.over }),
    ...(s.overlay && { overlay: true }),
    tol,
    hints: s.common.hints,
    ...(s.common.explanation && { explanation: s.common.explanation }),
    ...(s.common.skill && { skill: s.common.skill }),
    ...(s.common.onwrong && {
      onwrong: {
        slide: s.common.onwrong.slide,
        ...(s.common.onwrong.retry && { retry: true }),
      },
    }),
  };
}

function emitMatch(s: Extract<Stmt, { k: 'match' }>) {
  if (!s.common.ask) throw new CompileError('match needs an ask "..."', s.ln);
  if (s.pairs.length < 2) throw new CompileError('match needs at least 2 pair lines', s.ln);
  const pairs = s.pairs.map(([l, r]) => {
    if (l.k !== 'str') throw new CompileError('pair left side must be a string', s.ln);
    if (r.k !== 'str') throw new CompileError('pair right side must be a string', s.ln);
    return { left: l.v, right: r.v };
  });
  const lefts = pairs.map((p) => p.left);
  const rights = [...pairs.map((p) => p.right), ...s.decoys];
  const misses = s.misses.map((m) => {
    if (!lefts.includes(m.left))
      throw new CompileError(
        `miss "${m.left}": no pair has that left side${suggest(m.left, lefts)}`,
        m.ln
      );
    if (!rights.includes(m.right))
      throw new CompileError(
        `miss -> "${m.right}": that isn't one of the right-hand options${suggest(m.right, rights)}`,
        m.ln
      );
    if (pairs.some((p) => p.left === m.left && p.right === m.right))
      throw new CompileError(
        `miss "${m.left}" -> "${m.right}" is the correct pairing, not a mistake`,
        m.ln
      );
    return {
      left: m.left,
      right: m.right,
      why: m.why,
      ...(m.onwrong && { onwrong: branchIR(m.onwrong) }),
    };
  });
  return {
    kind: 'match' as const,
    prompt: s.common.ask,
    pairs,
    ...(s.decoys.length && { decoys: s.decoys }),
    ...(misses.length && { misses }),
    hints: s.common.hints,
    ...(s.common.explanation && { explanation: s.common.explanation }),
    ...(s.common.skill && { skill: s.common.skill }),
    ...(s.common.onwrong && {
      onwrong: {
        slide: s.common.onwrong.slide,
        ...(s.common.onwrong.retry && { retry: true }),
      },
    }),
  };
}

function emitOrder(s: Extract<Stmt, { k: 'order' }>) {
  if (!s.common.ask) throw new CompileError('order needs an ask "..."', s.ln);
  if (s.items.length < 2) throw new CompileError('order needs at least 2 item lines', s.ln);
  return {
    kind: 'order' as const,
    prompt: s.common.ask,
    items: s.items,
    ...(s.decoys.length && { decoys: s.decoys }),
    hints: s.common.hints,
    ...(s.common.explanation && { explanation: s.common.explanation }),
    ...(s.common.skill && { skill: s.common.skill }),
    ...(s.common.onwrong && {
      onwrong: {
        slide: s.common.onwrong.slide,
        ...(s.common.onwrong.retry && { retry: true }),
      },
    }),
  };
}

function emitEssay(s: Extract<Stmt, { k: 'essay' }>) {
  if (!s.common.ask) throw new CompileError('essay needs an ask "..."', s.ln);
  if (!s.model.trim())
    throw new CompileError(
      'essay needs its model answer, written as > lines under the ask; the student compares their own answer with it',
      s.ln
    );
  return {
    kind: 'essay' as const,
    prompt: s.common.ask,
    model: s.model,
    hints: s.common.hints,
    ...(s.common.explanation && { explanation: s.common.explanation }),
    ...(s.common.skill && { skill: s.common.skill }),
    ...(s.common.onwrong && {
      onwrong: {
        slide: s.common.onwrong.slide,
        ...(s.common.onwrong.retry && { retry: true }),
      },
    }),
  };
}

function emitSort(s: Extract<Stmt, { k: 'sort' }>) {
  if (!s.common.ask) throw new CompileError('sort needs an ask "..."', s.ln);
  if (s.bins.length < 2) throw new CompileError('sort needs at least 2 bin "..." groups', s.ln);
  const owner = new Map<string, string>();
  for (const bin of s.bins) {
    if (!bin.items.length) {
      throw new CompileError(`bin "${bin.label}" has no items to sort into it`, s.ln);
    }
    for (const item of bin.items) {
      const already = owner.get(item);
      if (already !== undefined) {
        throw new CompileError(
          `"${item}" is in both "${already}" and "${bin.label}", so it has no single right bin`,
          s.ln
        );
      }
      owner.set(item, bin.label);
    }
  }
  return {
    kind: 'sort' as const,
    prompt: s.common.ask,
    bins: s.bins,
    hints: s.common.hints,
    ...(s.common.explanation && { explanation: s.common.explanation }),
    ...(s.common.skill && { skill: s.common.skill }),
    ...(s.common.onwrong && {
      onwrong: {
        slide: s.common.onwrong.slide,
        ...(s.common.onwrong.retry && { retry: true }),
      },
    }),
  };
}

function emitMoves(s: Extract<Stmt, { k: 'moves' }>) {
  if (!s.common.ask) throw new CompileError('moves needs an ask "..."', s.ln);
  if (!s.start) throw new CompileError('moves needs a from "..." to start from', s.ln);
  if (!s.steps.length) throw new CompileError('moves needs at least one move', s.ln);
  const steps = s.steps.map((st) => {
    const correct = st.options.filter((o) => o.correct);
    if (correct.length !== 1)
      throw new CompileError(
        `each move needs exactly one * right choice, this one has ${correct.length}`,
        st.ln
      );
    if (st.options.length < 2)
      throw new CompileError('each move needs at least one wrong choice to pick against', st.ln);
    const texts = new Set(st.options.map((o) => o.text));
    if (texts.size !== st.options.length)
      throw new CompileError('a move lists the same choice twice', st.ln);
    return {
      result: st.result,
      options: st.options.map((o) => ({ text: o.text, ...(o.why && { why: o.why }) })),
      correct: st.options.findIndex((o) => o.correct),
    };
  });
  return {
    kind: 'moves' as const,
    prompt: s.common.ask,
    start: s.start,
    steps,
    hints: s.common.hints,
    ...(s.common.explanation && { explanation: s.common.explanation }),
    ...(s.common.skill && { skill: s.common.skill }),
    ...(s.common.onwrong && { onwrong: branchIR(s.common.onwrong) }),
  };
}

function emitTable(s: Extract<Stmt, { k: 'table' }>) {
  if (!s.common.ask) throw new CompileError('table needs an ask "..."', s.ln);
  if (!s.rows.length) throw new CompileError('table needs at least one row: ...', s.ln);
  const width = s.rows[0].length;
  if (s.vector) {
    if (s.rows.length > 1 || s.header || s.rowLabels)
      throw new CompileError(
        'a vector answer is one vector: line, with no row:, header: or rows: beside it',
        s.ln
      );
    if (width < 2) throw new CompileError('a vector needs at least two components', s.ln);
    if (s.vector === 'ijk' && width > 3)
      throw new CompileError(
        `vector ijk: takes two or three components, this one has ${width}`,
        s.ln
      );
  }
  if (s.header && s.header.length !== width) {
    throw new CompileError('table header length must match row length', s.ln);
  }
  if (s.rowLabels && s.rowLabels.length !== s.rows.length) {
    throw new CompileError(
      `table rows: has ${s.rowLabels.length} labels for ${s.rows.length} rows`,
      s.ln
    );
  }
  const tolerance = s.tolerance ? cNum(s.tolerance, {}, s.ln) : 1e-6;
  if (tolerance < 0) throw new CompileError('tolerance must not be negative', s.ln);
  let hasBlank = false;
  const rows = s.rows.map((row) => {
    if (row.length !== width) {
      throw new CompileError('every table row must have the same number of cells', s.ln);
    }
    return row.map(({ expr: cellExpr, wrong: wrongLines, ln }) => {
      if (cellExpr.k === 'call' && cellExpr.fn === 'blank') {
        if (cellExpr.args.length !== 1) {
          throw new CompileError('blank(...) takes exactly one expected answer', s.ln);
        }
        hasBlank = true;
        const answer = cNum(cellExpr.args[0], {}, s.ln);
        const wrong = wrongLines.map((w) => {
          if ('expr' in w)
            throw new CompileError(
              'a table blank only takes a number, so wrong expr has nothing to match; write wrong <value>',
              w.ln
            );
          const value = cNum(w.value, {}, w.ln);
          if (Math.abs(value - answer) <= tolerance)
            throw new CompileError(`wrong ${value} is also a right answer`, w.ln);
          return {
            value,
            ...(w.why && { why: w.why }),
            ...(w.onwrong && { onwrong: branchIR(w.onwrong) }),
          };
        });
        return { blank: true as const, answer, ...(wrong.length && { wrong }) };
      }
      if (wrongLines.length)
        throw new CompileError('only a blank(...) cell can carry wrong lines', ln);
      return { value: cNum(cellExpr, {}, s.ln) };
    });
  });
  if (!hasBlank) throw new CompileError('table needs at least one blank(...) cell', s.ln);
  return {
    kind: 'table' as const,
    prompt: s.common.ask,
    ...(s.header && { header: s.header }),
    ...(s.rowLabels && { rowLabels: s.rowLabels }),
    rows,
    ...(s.vector && { vector: s.vector }),
    tolerance,
    hints: s.common.hints,
    ...(s.common.explanation && { explanation: s.common.explanation }),
    ...(s.common.skill && { skill: s.common.skill }),
    ...(s.common.onwrong && {
      onwrong: {
        slide: s.common.onwrong.slide,
        ...(s.common.onwrong.retry && { retry: true }),
      },
    }),
  };
}

function validateGoalIds(expr: Expr, allowed: string[], ln: number): void {
  const walk = (e: Expr): void => {
    switch (e.k) {
      case 'id': {
        if (allowed.includes(e.name) || e.name in CONSTS) return;
        const cands = [...allowed, ...Object.keys(CONSTS)];
        throw new CompileError(`"${e.name}" is not defined here${suggest(e.name, cands)}`, ln);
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

function emitGoal(
  s: Extract<Stmt, { k: 'goal' }>,
  allowedIds: string[],
  state: NonNullable<SceneIR['state']>
) {
  const whenExpr = s.props.get('when');
  if (!whenExpr || whenExpr === true) throw new CompileError('goal needs a when: condition', s.ln);
  validateGoalIds(whenExpr, allowedIds, s.ln);
  const when = asIR(lower(whenExpr, {}));
  const clock = clockRead(when, state);
  if (clock)
    throw new CompileError(
      `a goal is met by what the student does, and "${clock}" is a clock, so waiting alone would meet it. make the goal read a param the student moves`,
      s.ln
    );
  const hint = pStr(s.props, 'hint');
  const ladder = pStrList(s.props, 'hints');
  if (hint && ladder) throw new CompileError('a goal takes hint: or hints: [...], not both', s.ln);
  if (ladder && (!ladder.length || ladder.some((h) => !h)))
    throw new CompileError('hints: needs a list of strings', s.ln);
  const showme = emitShowme(s.props.get('showme'), s.props.get('dur'), state, s.ln);
  return {
    prompt: s.prompt,
    when,
    ...(hint && { hint }),
    ...(ladder && { hints: ladder }),
    ...(showme && { showme }),
  };
}

function emitShowme(
  props: Expr | true | undefined,
  dur: Expr | true | undefined,
  state: NonNullable<SceneIR['state']>,
  ln: number
) {
  const showme = showmeDict(props, ln);
  if (showme) {
    const settable = Object.keys(state);
    for (const [k, v] of Object.entries(showme)) {
      const sv = state[k];
      if (!sv)
        throw new CompileError(`showme: "${k}" is not defined here${suggest(k, settable)}`, ln);
      if (isClock(sv))
        throw new CompileError(
          `showme: can't set "${k}": "${k}" is a clock, only time moves it`,
          ln
        );
      if (typeof v === 'string') {
        if (sv.type !== 'enum')
          throw new CompileError(`showme: "${k}" is a ${sv.type}, so it takes no text`, ln);
        if (!sv.options.includes(v))
          throw new CompileError(
            `showme: "${k}" has no option "${v}"${suggest(v, sv.options)}`,
            ln
          );
      } else if (sv.type === 'enum') {
        throw new CompileError(
          `showme: "${k}" is a choice, so give it one of its options in quotes`,
          ln
        );
      }
    }
  }
  const duration = dur && dur !== true ? cNum(dur, {}, ln) : undefined;
  if (duration != null && !showme)
    throw new CompileError('dur: only means something with showme:', ln);
  return showme && { set: showme, ...(duration != null && { duration }) };
}

function exerciseShowme(common: ExerciseCommon, scene: SceneIR | undefined) {
  const cue = common.showme ?? common.dur;
  if (!cue) return undefined;
  if (common.showme && !scene)
    throw new CompileError("showme: plays on the slide's scene, and this slide has none", cue.ln);
  const showme = emitShowme(common.showme?.expr, common.dur?.expr, scene?.state ?? {}, cue.ln);
  if (showme && !common.hints.length)
    throw new CompileError(
      'showme: is offered once the hints run out, so give the exercise a hint first',
      cue.ln
    );
  return showme;
}

function emitScenes(
  groups: Extract<Stmt, { k: 'scene' }>[][],
  macros: Macros | undefined,
  roles: Roles
): { scene?: SceneIR; pane?: PaneIR; scenes?: SceneBlockIR[] } {
  const flat = groups.flat();
  if (!flat.length) return {};
  if (flat.length === 1) return { scene: emit(flat, macros, roles) };
  const late = flat.slice(1).find((item) => item.spaceType === 'circuit');
  if (late)
    throw new CompileError(
      flat[0].spaceType === 'circuit'
        ? 'a slide can have one circuit'
        : 'put the circuit first; the scenes after it can read its currents, not the other way round',
      late.ln
    );
  const own = flat.map((item) => emit([item], macros, roles, { stateOnly: true }).state);
  const attention: Attention[] = [];
  const emitted: SceneIR[] = [];
  let before: SceneIR['state'] = {};
  let derived: string[] | undefined;
  flat.forEach((item, i) => {
    const later = Object.fromEntries(
      own
        .slice(i + 1)
        .flatMap((st) => Object.entries(st))
        .filter(([k]) => !(k in own[i]) && !(k in before))
    );
    const sc = emit([item], macros, roles, {
      shared: { ...later, ...before },
      attention,
      derived,
    });
    if (i === 0 && sc.space.type === 'circuit') derived = circuitNames(sc.objects);
    before = { ...before, ...sc.state };
    emitted.push(sc);
  });
  checkAttention(
    attention,
    emitted.flatMap((sc) => sc.objects)
  );

  let at = 0;
  const views = groups.map((g) => {
    const pair = emitted.slice(at, at + g.length);
    at += g.length;
    return pair;
  });
  const timed = emitted.filter((sc) => sc.timeline);
  if (timed.length > 1)
    throw new CompileError(
      'only one scene on a slide can have steps; the slide plays one timeline',
      flat[emitted.indexOf(timed[1])].ln
    );
  if (timed.length && !views[0].includes(timed[0]))
    throw new CompileError(
      'steps belong on the first scene of the slide, where the timeline is shown',
      flat[emitted.indexOf(timed[0])].ln
    );
  const controlsOf = (pair: SceneIR[]) => pair.flatMap((sc) => sc.controls ?? []);
  const paneOf = (sc?: SceneIR): PaneIR | undefined =>
    sc && { space: sc.space, objects: sc.objects };

  const [first, second] = views[0];
  const controls = controlsOf(views[0]);
  const scenes = views.slice(1).map(([main, beside]): SceneBlockIR => {
    const own = controlsOf([main, ...(beside ? [beside] : [])]);
    return {
      space: main.space,
      objects: main.objects,
      ...(own.length && { controls: own }),
      ...(beside && { pane: paneOf(beside) }),
    };
  });
  return {
    scene: {
      version: first.version,
      state: before,
      space: first.space,
      objects: first.objects,
      ...(controls.length && { controls }),
      ...(timed.length && { timeline: timed[0].timeline }),
    },
    ...(second && { pane: paneOf(second) }),
    ...(scenes.length && { scenes }),
  };
}

function emitLive(
  body: BlockIR[],
  scene: SceneIR | undefined,
  allowedIds: string[],
  vary: string[],
  ln: number
): Record<string, ExprIR> | undefined {
  const live: Record<string, ExprIR> = {};
  const params = Object.entries(scene?.state ?? {})
    .filter(([, def]) => def.type === 'number')
    .map(([name]) => name);
  mapBodyText(body, (text) => {
    const marks = new RegExp(DRAG_MARK.source, 'g');
    for (let m = marks.exec(text); m; m = marks.exec(text)) {
      const def = scene?.state[m[1]];
      if (def?.type !== 'number')
        throw new CompileError(
          `[...]{drag:${m[1]}}: this slide has no param "${m[1]}" to drag${suggest(m[1], params)}`,
          ln
        );
      if (isClock(def))
        throw new CompileError(
          `[...]{drag:${m[1]}}: "${m[1]}" is a clock, only time moves it. drag the param its rate reads instead`,
          ln
        );
      if (def.min == null || def.max == null)
        throw new CompileError(
          `[...]{drag:${m[1]}}: param "${m[1]}" needs a range: [min, max] to be dragged across`,
          ln
        );
    }
    const bare = text.replace(new RegExp(MEMORY_REF.source, 'g'), '');
    const spans = new RegExp(LIVE_SPAN.source, 'g');
    for (let m = spans.exec(bare); m; m = spans.exec(bare)) {
      const inner = m[1].trim();
      if (vary.includes(inner) || inner in live) continue;
      if (!scene)
        throw new CompileError(
          `\${${inner}} in the text reads the slide's scene as it changes, and this slide has no scene`,
          ln
        );
      let frag: Expr;
      try {
        frag = parseExprTokens(lex(inner));
      } catch {
        throw new CompileError(`bad expression in \${${inner}}`, ln);
      }
      validateGoalIds(frag, allowedIds, ln);
      live[inner] = lowerShown(frag, {});
    }
    return text;
  });
  return Object.keys(live).length ? live : undefined;
}

const TERM_REF = /\[[^\]\n]+\]\{term:([^}\s]*)\}/g;
const TERM_KEY = /^[a-z][a-z0-9_]*$/;
const NO_TERMS: ReadonlySet<string> = new Set();

function emitSlide(
  s: SlideStmt,
  i: number,
  lessonMacros?: Macros,
  roles: Roles = STANDARD_ROLES,
  terms: ReadonlySet<string> = NO_TERMS
) {
  // slug() keeps [a-z0-9] only, so a non-latin title either collapses to
  // nothing (leaving a positional id that moves when slides are reordered) or
  // survives as its latin scraps, which collide. slide ids are a database key.
  if (!pStr(s.props, 'id') && /[^\x00-\x7F]/.test(s.title)) {
    throw new CompileError(
      `slide "${s.title}" needs an explicit id: because its title is not ascii, and ids are derived from the title`,
      s.ln
    );
  }
  const id = slideIdFor(s.props, s.title, i);
  const body: BlockIR[] = [];
  const sceneGroups: Extract<Stmt, { k: 'scene' }>[][] = [];
  const tinted = (text: string, ln: number) => {
    const marks = new RegExp(TERM_REF.source, 'g');
    for (let ref = marks.exec(text); ref; ref = marks.exec(text)) {
      if (!terms.has(ref[1]))
        throw new CompileError(
          `[...]{term:${ref[1]}}: this lesson declares no term "${ref[1]}"${suggest(ref[1], [...terms])}`,
          ln
        );
    }
    return applyRoles(text, roles, (name) => {
      throw new CompileError(
        `[...]{${name}}: "${name}" is not a colour role or a colour${suggest(name, [...Object.keys(roles), ...COLOR_TOKENS])}`,
        ln
      );
    });
  };
  let exercise:
    | ReturnType<typeof emitQuiz>
    | ReturnType<typeof emitNumeric>
    | ReturnType<typeof emitBuild>
    | ReturnType<typeof emitHotspot>
    | ReturnType<typeof emitSketch>
    | ReturnType<typeof emitMatch>
    | ReturnType<typeof emitOrder>
    | ReturnType<typeof emitSort>
    | ReturnType<typeof emitTable>
    | ReturnType<typeof emitMoves>
    | ReturnType<typeof emitEssay>
    | undefined;
  const goalItems: Extract<Stmt, { k: 'goal' }>[] = [];

  for (const item of s.items) {
    if ('common' in item && item.common.expect && item.k !== 'numeric') {
      throw new CompileError(
        `expect: only works on a numeric exercise, not ${item.k}`,
        item.common.expect.ln
      );
    }
    if ('common' in item && item.common.reading && item.k !== 'quiz' && item.k !== 'numeric') {
      throw new CompileError(
        `reading: only works on a quiz or a numeric exercise, not ${item.k}`,
        item.common.reading.ln
      );
    }
    if (item.k === 'prose') {
      const last = body[body.length - 1];
      const text = tinted(item.text, item.ln);
      if (text.trim()) {
        if (last?.kind === 'prose') last.text = `${last.text}\n\n${text}`;
        else body.push({ kind: 'prose', text });
      }
    } else if (item.k === 'callout') {
      if (!item.text.trim())
        throw new CompileError(`${item.tone} needs at least one > line inside it`, item.ln);
      if (item.title !== null && !item.title.trim())
        throw new CompileError(
          `${item.tone} has an empty title, leave the title off and the box names itself`,
          item.ln
        );
      const source = pStr(item.props, 'source');
      if (item.props.has('source') && !source)
        throw new CompileError(
          `${item.tone} source: must be a string saying where it comes from, like source: "p. 14"`,
          item.ln
        );
      if (source?.includes('${'))
        throw new CompileError(
          `${item.tone} source: is shown as plain text, so the \${...} in it would reach the student as written`,
          item.ln
        );
      body.push({
        kind: 'callout',
        tone: item.tone,
        ...(item.title !== null && { title: tinted(item.title, item.ln) }),
        ...(source && { source }),
        text: tinted(item.text, item.ln),
      });
    } else if (item.k === 'law') {
      if (!item.name.trim())
        throw new CompileError('law needs a name, like law "Ohm\'s law" { ... }', item.ln);
      const tex = pStr(item.props, 'tex');
      if (!tex?.trim())
        throw new CompileError(`law "${item.name}" needs tex: "..." holding the formula`, item.ln);
      if (tex.includes('$'))
        throw new CompileError(
          `law "${item.name}": tex: is the formula itself, so leave out the $ around it`,
          item.ln
        );
      const units = pStr(item.props, 'units');
      if (item.props.has('units') && !units?.trim())
        throw new CompileError(
          `law "${item.name}": units: must be a string, like units: "$I$ in A, $t$ in s"`,
          item.ln
        );
      body.push({
        kind: 'law',
        name: item.name,
        tex,
        ...(units && { units: tinted(units, item.ln) }),
        ...(item.text.trim() && { text: tinted(item.text, item.ln) }),
      });
    } else if (item.k === 'worked') {
      if (item.title !== null && !item.title.trim())
        throw new CompileError('worked has an empty title, leave the title off instead', item.ln);
      if (item.steps.length < 2)
        throw new CompileError(
          'worked needs at least two steps; a single line is a law or $$...$$ in prose',
          item.ln
        );
      const tint = (text: string) => tinted(text, item.ln);
      body.push({
        kind: 'worked',
        ...(item.title !== null && { title: tint(item.title) }),
        steps: item.steps.map((st) => emitWorkedStep(st, tint)),
        ...(item.text.trim() && { text: tint(item.text) }),
      });
    } else if (item.k === 'scene') {
      const group =
        body[body.length - 1]?.kind === 'scene' ? sceneGroups[sceneGroups.length - 1] : undefined;
      if (group?.length === 2)
        throw new CompileError(
          'two scenes in a row sit side by side, and a pair is the most that fits; put text between this one and the pair to stack it below',
          item.ln
        );
      if (group) group.push(item);
      else {
        body.push({ kind: 'scene', ...(sceneGroups.length && { index: sceneGroups.length - 1 }) });
        sceneGroups.push([item]);
      }
    } else if (item.k === 'quiz') {
      if (exercise) throw new CompileError('a slide can have at most one exercise', item.ln);
      exercise = emitQuiz(item);
    } else if (item.k === 'numeric') {
      if (exercise) throw new CompileError('a slide can have at most one exercise', item.ln);
      exercise = emitNumeric(item);
    } else if (item.k === 'build') {
      if (exercise) throw new CompileError('a slide can have at most one exercise', item.ln);
      exercise = emitBuild(item);
    } else if (item.k === 'hotspot') {
      if (exercise) throw new CompileError('a slide can have at most one exercise', item.ln);
      exercise = emitHotspot(item);
    } else if (item.k === 'sketch') {
      if (exercise) throw new CompileError('a slide can have at most one exercise', item.ln);
      exercise = emitSketch(item);
    } else if (item.k === 'match') {
      if (exercise) throw new CompileError('a slide can have at most one exercise', item.ln);
      exercise = emitMatch(item);
    } else if (item.k === 'order') {
      if (exercise) throw new CompileError('a slide can have at most one exercise', item.ln);
      exercise = emitOrder(item);
    } else if (item.k === 'sort') {
      if (exercise) throw new CompileError('a slide can have at most one exercise', item.ln);
      exercise = emitSort(item);
    } else if (item.k === 'table') {
      if (exercise) throw new CompileError('a slide can have at most one exercise', item.ln);
      exercise = emitTable(item);
    } else if (item.k === 'moves') {
      if (exercise) throw new CompileError('a slide can have at most one exercise', item.ln);
      exercise = emitMoves(item);
    } else if (item.k === 'essay') {
      if (exercise) throw new CompileError('a slide can have at most one exercise', item.ln);
      const essay = emitEssay(item);
      exercise = { ...essay, model: tinted(essay.model, item.ln) };
    } else if (item.k === 'goal') {
      goalItems.push(item);
    }
  }

  const { scene, pane, scenes } = emitScenes(sceneGroups, lessonMacros, roles);
  const stateIds = scene ? Object.keys(scene.state ?? {}) : [];
  const allowedIds =
    scene?.space.type === 'circuit'
      ? [
          ...stateIds,
          ...circuitNames(slideScenes({ scene, pane, scenes }).flatMap((sc) => sc.objects)),
        ]
      : stateIds;
  const reading = s.items.flatMap((it) => ('common' in it && it.common.reading) || [])[0];
  const quizItem = s.items.find((it) => it.k === 'quiz') as
    | Extract<Stmt, { k: 'quiz' }>
    | undefined;
  if (exercise && reading) {
    if (scene?.space.type !== 'circuit')
      throw new CompileError(
        'reading: needs a scene circuit on the slide to read from',
        reading.ln
      );
    validateGoalIds(reading.expr, allowedIds, reading.ln);
    Object.assign(exercise, { reading: asIR(lower(reading.expr, {})) });
  } else if (quizItem?.options.some((o) => o.value)) {
    throw new CompileError(
      'value: on an option only means something next to reading:',
      quizItem.ln
    );
  }
  const tint = (t: string) => applyRoles(t, roles, () => {});
  const goals = goalItems.map((g) => {
    const goal = emitGoal(g, allowedIds, scene?.state ?? {});
    return { ...goal, prompt: tint(goal.prompt) };
  });
  if (exercise && Object.keys(roles).length) {
    const ex: any = { ...exercise, prompt: tint(exercise.prompt) };
    if (ex.explanation) ex.explanation = tint(ex.explanation);
    if (ex.kind === 'quiz')
      ex.options = ex.options.map((o: any) => ({
        ...o,
        text: tint(o.text),
        ...(o.why && { why: tint(o.why) }),
      }));
    exercise = ex;
  }

  const exerciseItem = s.items.find((it) => 'common' in it) as
    | { common: ExerciseCommon }
    | undefined;
  const after = exerciseItem?.common.after;
  if (after && exercise) {
    if (after.on === 'goals' && !goals.length)
      throw new CompileError('after: goals needs a goal on the slide', after.ln);
    if (typeof after.on === 'number') {
      const steps = scene?.timeline?.length ?? 0;
      if (!Number.isInteger(after.on) || after.on < 1 || after.on > steps)
        throw new CompileError(
          steps
            ? `after: ${after.on} is not a step; the timeline has steps 1 to ${steps}`
            : 'after: <step> needs a scene with a timeline',
          after.ln
        );
    }
  }

  const ladder = exerciseItem?.common.stuck;
  const stuck = ladder && exercise && emitStuck(ladder, exercise, (t) => tinted(t, ladder.ln));
  const showme = exerciseItem && exerciseShowme(exerciseItem.common, scene);

  if (
    scene?.space?.type === 'numberline' &&
    (exercise?.kind === 'hotspot' || exercise?.kind === 'sketch')
  ) {
    throw new CompileError(
      `a ${exercise.kind} exercise needs a plane scene; the numberline renderer can't host its input layer`,
      s.ln
    );
  }

  const vary =
    exercise?.kind === 'numeric' && 'vary' in exercise ? exercise.vary.map((v) => v.name) : [];
  const live = emitLive(body, scene, allowedIds, vary, s.ln);

  if (JSON.stringify([exercise, stuck, goals]).includes(']{drag:'))
    throw new CompileError(
      'a number in the text is dragged from the text of a slide, so take [...]{drag:...} out of the exercise or goal',
      s.ln
    );

  if (JSON.stringify([exercise, stuck, goals]).includes(']{term:'))
    throw new CompileError(
      'a glossary word only opens from the text of a slide, so take [...]{term:...} out of the exercise or goal',
      s.ln
    );

  const category = pStr(s.props, 'cat');
  const skill = pStr(s.props, 'skill');
  const hidden = pBool(s.props, 'hidden');
  const beat = pBeat(s.props, s.ln);
  const then = pStr(s.props, 'then');
  if (then && !hidden) throw new CompileError('then: only works on a hidden slide', s.ln);
  return {
    id,
    title: s.title,
    ...(beat && { beat }),
    ...(then && { then }),
    ...(category && { category }),
    ...(skill && { skill }),
    ...(hidden && { hidden }),
    ...(body.length && { body }),
    ...(scene && { scene }),
    ...(pane && { pane }),
    ...(scenes && { scenes }),
    ...(exercise && {
      exercise: {
        ...exercise,
        ...(after && { after: after.on }),
        ...(stuck && { stuck }),
        ...(showme && { showme }),
      },
    }),
    ...(goals.length && { goals }),
    ...(live && { live }),
  };
}

function emitStuck(
  w: WorkedStmt,
  exercise: { kind: string },
  tint: (text: string) => string
): { steps: ReturnType<typeof emitWorkedStep>[]; text?: string } {
  if (w.title !== null)
    throw new CompileError(
      "a worked ladder opens from the I'm stuck button, so it takes no title",
      w.ln
    );
  if (w.steps.length < 3)
    throw new CompileError(
      'a worked ladder needs at least 3 steps: what the question asks, the working, then the answer',
      w.ln
    );
  if (w.steps.length > 6)
    throw new CompileError(
      'a worked ladder has at most 6 steps; fold the finer ones into a detail { } under a step',
      w.ln
    );
  if ('vary' in exercise)
    throw new CompileError(
      'a worked ladder has fixed numbers, so it would be wrong for a numeric that varies; take out vary or the ladder',
      w.ln
    );
  const stuck = {
    steps: w.steps.map((st) => emitWorkedStep(st, tint)),
    ...(w.text.trim() && { text: tint(w.text) }),
  };
  if (JSON.stringify(stuck).includes('${'))
    throw new CompileError(
      'a worked ladder is fixed text, so it cannot fill in ${...}; write the value out',
      w.ln
    );
  return stuck;
}

function emitWorkedStep(
  st: WorkedStep,
  tint: (text: string) => string
): { tex: string; why?: string; detail?: { tex: string; why?: string }[] } {
  if (!st.tex.trim())
    throw new CompileError('this step has no math; step "..." holds the line itself', st.ln);
  if (st.tex.includes('$'))
    throw new CompileError(
      'a step is the math itself, so leave out the $ around it, like step "2x = 8"',
      st.ln
    );
  const tex = lowerNew(st.tex);
  if (tex === null)
    throw new CompileError('\\new needs braces around what changed, like \\new{6x}', st.ln);
  if (st.why !== null && !st.why.trim())
    throw new CompileError('why: is empty; say why this step follows, or leave it off', st.ln);
  if (st.detail?.length === 0)
    throw new CompileError('detail needs at least one step inside it', st.ln);
  return {
    tex,
    ...(st.why !== null && { why: tint(st.why) }),
    ...(st.detail && { detail: st.detail.map((d) => emitWorkedStep(d, tint)) }),
  };
}

function refLine(source: string[], from: number, to: number, ref: { fn: string; name: string }) {
  const needles = [`${ref.fn}("${ref.name}"`, `${ref.fn}(\\"${ref.name}\\"`];
  for (let ln = from; ln <= Math.min(to, source.length); ln++) {
    if (needles.some((n) => source[ln - 1].includes(n))) return ln;
  }
  return from;
}

function validateMemory(
  slides: ReturnType<typeof emitSlide>[],
  stmts: SlideStmt[],
  source: string[]
) {
  slides.forEach((s, i) => {
    const at = (ref: { fn: string; name: string }) =>
      refLine(source, stmts[i].ln, (stmts[i + 1]?.ln ?? Infinity) - 1, ref);
    const texts = [
      slideProse(s),
      s.exercise?.prompt ?? '',
      s.exercise?.explanation ?? '',
      s.exercise?.kind === 'essay' ? s.exercise.model : '',
      ...(s.goals ?? []).map((g) => g.prompt),
    ];
    for (const ref of texts.flatMap(memoryRefs)) {
      const earlier = slides.slice(0, i);
      if (ref.fn === 'answer') {
        const from = earlier.find((e) => e.id === ref.name);
        if (!from)
          throw new CompileError(
            `answer("${ref.name}") needs a slide before this one with that id${suggest(
              ref.name,
              earlier.map((e) => e.id)
            )}`,
            at(ref)
          );
        if (from.exercise?.kind !== 'quiz' && from.exercise?.kind !== 'numeric')
          throw new CompileError(
            `answer("${ref.name}") can only show a quiz or numeric answer`,
            at(ref)
          );
      } else {
        const kept = slides.slice(0, i + 1).flatMap((e) =>
          Object.entries(e.scene?.state ?? {})
            .filter(([, d]) => d.type === 'number' && (d as { keep?: boolean }).keep)
            .map(([n]) => n)
        );
        if (!kept.includes(ref.name))
          throw new CompileError(
            `recall("${ref.name}") needs a param ${ref.name} { keep } on this slide or an earlier one${suggest(ref.name, kept)}`,
            at(ref)
          );
      }
    }
  });
}

export function exerciseBranches(
  exercise: ReturnType<typeof emitSlide>['exercise'] | LessonIR['slides'][number]['exercise']
): { slide: string; retry?: boolean }[] {
  if (!exercise) return [];
  const out = exercise.onwrong ? [exercise.onwrong] : [];
  if (exercise.kind === 'quiz')
    for (const o of exercise.options) if (o.onwrong) out.push(o.onwrong);
  if (exercise.kind === 'numeric')
    for (const w of exercise.wrong ?? []) if (w.onwrong) out.push(w.onwrong);
  if (exercise.kind === 'match')
    for (const m of exercise.misses ?? []) if (m.onwrong) out.push(m.onwrong);
  if (exercise.kind === 'table')
    for (const cell of exercise.rows.flat())
      if ('blank' in cell) for (const w of cell.wrong ?? []) if (w.onwrong) out.push(w.onwrong);
  return out;
}

// the last check on purpose, so a lesson with a real mistake hears about that first
function validateExerciseIds(slides: ReturnType<typeof emitSlide>[], stmts: SlideStmt[]) {
  slides.forEach((s, i) => {
    if (s.exercise && !pStr(stmts[i].props, 'id')) {
      throw new CompileError(
        `slide "${stmts[i].title}" needs an explicit id: because it has an exercise, and the answer, the attempts and the review card are all stored under that id`,
        stmts[i].ln
      );
    }
  });
}

function validateSlideFlow(slides: ReturnType<typeof emitSlide>[], stmts: SlideStmt[]) {
  const byId = new Map<string, ReturnType<typeof emitSlide>>();
  slides.forEach((s, i) => {
    if (byId.has(s.id))
      throw new CompileError(
        `two slides share the id "${s.id}"; ids must be unique so progress and detours can find them`,
        stmts[i].ln
      );
    byId.set(s.id, s);
  });

  slides.forEach((s, i) => {
    for (const branch of exerciseBranches(s.exercise)) {
      const ln = stmts[i].ln;
      const target = byId.get(branch.slide);
      if (!target)
        throw new CompileError(
          `onwrong: "${branch.slide}" is not a slide in this lesson${suggest(branch.slide, byId.keys())}`,
          ln
        );
      if (target.id === s.id)
        throw new CompileError(`onwrong: "${branch.slide}" points at its own slide`, ln);
      if (!target.hidden)
        throw new CompileError(
          `onwrong: "${branch.slide}" needs hidden: true, or it would also show on the main path`,
          ln
        );
      if (exerciseBranches(target.exercise).length)
        throw new CompileError(
          `onwrong: "${branch.slide}" is itself a detour; detours can't chain`,
          ln
        );
    }
  });

  slides.forEach((s, i) => {
    const seen = [s.id];
    let at = s;
    while (at.then) {
      const ln = stmts[i].ln;
      const nextSlide = byId.get(at.then);
      if (!nextSlide)
        throw new CompileError(
          `then: "${at.then}" is not a slide in this lesson${suggest(at.then, byId.keys())}`,
          ln
        );
      if (!nextSlide.hidden)
        throw new CompileError(`then: "${at.then}" needs hidden: true, it is part of a detour`, ln);
      if (seen.includes(nextSlide.id))
        throw new CompileError(`then: "${at.then}" loops back on itself`, ln);
      seen.push(nextSlide.id);
      if (seen.length > MAX_DETOUR_SLIDES)
        throw new CompileError(
          `a detour can be at most ${MAX_DETOUR_SLIDES} slides long; this one runs ${seen.join(' -> ')}`,
          ln
        );
      at = nextSlide;
    }
  });

  if (slides.every((s) => s.hidden))
    throw new CompileError('a lesson needs at least one slide that is not hidden');
}

function validateBank(slides: ReturnType<typeof emitSlide>[], stmts: SlideStmt[]) {
  slides.forEach((s, i) => {
    const ln = stmts[i].ln;
    if (s.hidden || exerciseBranches(s.exercise).length)
      throw new CompileError(
        `a bank has no detours, a wrong answer shows the worked solution in ! instead, so drop ${s.hidden ? 'hidden:' : 'onwrong:'} here`,
        ln
      );
    if (!s.exercise)
      throw new CompileError(
        'every slide in a bank is a question, so this one needs an exercise',
        ln
      );
    if (!(s.exercise.skill ?? s.skill))
      throw new CompileError(
        'a bank question needs a skill:, since mastery is what a bank is for',
        ln
      );
  });
}

function emitTerms(stmts: Extract<Stmt, { k: 'lesson' }>['terms'], roles: Roles) {
  const seen = new Set<string>();
  return stmts.map((t) => {
    if (!TERM_KEY.test(t.key))
      throw new CompileError(
        `term ${t.key}: the key is lowercase latin letters, digits and _, like term drift_velocity "..."`,
        t.ln
      );
    if (seen.has(t.key)) throw new CompileError(`term ${t.key} is declared twice`, t.ln);
    seen.add(t.key);
    if (!t.label.trim())
      throw new CompileError(
        `term ${t.key} needs the word it explains, like term ${t.key} "Drift velocity" { ... }`,
        t.ln
      );
    if (!t.text.trim())
      throw new CompileError(`term ${t.key} needs at least one > line saying what it means`, t.ln);
    if (t.text.includes('{term:'))
      throw new CompileError(
        `term ${t.key}: a meaning can't lean on another term, say it in plain words`,
        t.ln
      );
    const text = applyRoles(t.text, roles, (name) => {
      throw new CompileError(
        `[...]{${name}}: "${name}" is not a colour role or a colour${suggest(name, [...Object.keys(roles), ...COLOR_TOKENS])}`,
        t.ln
      );
    });
    return { key: t.key, label: t.label, text };
  });
}

export function emitLesson(stmts: Stmt[], source = ''): LessonIR {
  const root = stmts[0];
  if (!root || root.k !== 'lesson') throw new CompileError('expected a lesson block');

  const lessonMacros: Macros = new Map();
  for (const d of root.defs) lessonMacros.set(d.name, { params: d.params, body: d.body });

  const course = pStr(root.props, 'course');
  const skills = pStrList(root.props, 'skills');
  const requires = pStrList(root.props, 'requires');
  const unit = pStr(root.props, 'unit');
  const summary = pStr(root.props, 'summary');
  const difficulty = pEnum(root.props, 'difficulty', LESSON_DIFFICULTIES, root.ln);
  const icon = pEnum(root.props, 'icon', LESSON_ICONS, root.ln);
  const kind = pEnum(root.props, 'kind', LESSON_KINDS, root.ln);
  const roles: Roles = { ...STANDARD_ROLES };
  for (const r of root.roles) {
    if (!isColorToken(r.color))
      throw new CompileError(
        `role ${r.name} = ${r.color}: the colour must be one of ${COLOR_TOKENS.join(', ')}${suggest(r.color, COLOR_TOKENS)}`,
        r.ln
      );
    if (isColorToken(r.name))
      throw new CompileError(`role ${r.name}: that name is already a colour`, r.ln);
    if (roles[r.name]) throw new CompileError(`role ${r.name} is declared twice`, r.ln);
    roles[r.name] = r.color as ColorToken;
  }
  const terms = emitTerms(root.terms, roles);
  const termKeys = new Set(terms.map((t) => t.key));
  const slides = root.slides.map((s, i) => emitSlide(s, i, lessonMacros, roles, termKeys));
  if (kind === 'bank') validateBank(slides, root.slides);
  validateSlideFlow(slides, root.slides);
  validateMemory(slides, root.slides, source.split('\n'));
  validateExerciseIds(slides, root.slides);
  const ir = {
    version: LESSON_IR_VERSION,
    title: root.title,
    ...(course && { course }),
    ...(skills && { skills }),
    ...(requires && { requires }),
    ...(unit && { unit }),
    ...(difficulty && { difficulty }),
    ...(icon && { icon }),
    ...(summary && { summary }),
    ...(kind && { kind }),
    ...(terms.length && { terms }),
    slides,
  };

  const result = lessonSchema.safeParse(ir);
  if (!result.success) {
    const first = result.error.issues[0];
    throw new CompileError(`invalid lesson IR: ${first.path.join('.')} - ${first.message}`);
  }
  return result.data;
}

export function emitVideo(stmts: Stmt[]): VideoIR {
  const root = stmts[0];
  if (!root || root.k !== 'video') throw new CompileError('expected a video block');

  const title = pStr(root.props, 'title');
  if (!title) {
    throw new CompileError('video requires a title', root.ln);
  }

  const lang = pIdOrStr(root.props, 'lang');
  if (lang !== 'ar' && lang !== 'en') {
    throw new CompileError('video requires lang to be "ar" or "en"', root.ln);
  }

  const subject = pIdOrStr(root.props, 'subject');
  if (subject !== 'math' && subject !== 'physics') {
    throw new CompileError('video requires subject to be "math" or "physics"', root.ln);
  }

  const lesson = pStr(root.props, 'lesson');
  if (root.props.has('lesson') && lesson === undefined) {
    throw new CompileError('lesson must be a string', root.ln);
  }

  if (root.shots.length === 0) {
    throw new CompileError('video needs at least one shot', root.ln);
  }

  const shotIds = new Set<string>();
  const shots = root.shots.map((shot, shotIndex) => {
    const explicitId = pStr(shot.props, 'id');
    if (shot.props.has('id') && explicitId === undefined) {
      throw new CompileError('shot id must be a string', shot.ln);
    }
    const id = explicitId ?? `shot-${shotIndex + 1}`;
    if (shotIds.has(id)) {
      throw new CompileError(`two shots with the same id "${id}"`, shot.ln);
    }
    shotIds.add(id);

    if (shotIndex === 0 && shot.enter) {
      throw new CompileError('the first shot has nothing to zoom from', shot.enter.ln);
    }

    if (shot.screens.length === 0) {
      throw new CompileError('shot needs at least one screen', shot.ln);
    }

    let sceneIR: SceneIR | undefined = undefined;
    if (shot.scene) {
      sceneIR = emit([shot.scene]);
    }

    const screens = shot.screens.map((screen) => {
      const items = screen.items.map((item) => {
        if (item.kind === 'set') {
          if (!sceneIR) {
            throw new CompileError('set needs a scene in this shot', item.ln);
          }
          for (const [key, val] of Object.entries(item.values)) {
            if (!(key in sceneIR.state)) {
              throw new CompileError(
                `"${key}" is not declared in this shot's scene${suggest(key, Object.keys(sceneIR.state))}`,
                item.ln
              );
            }
            const stateDef = sceneIR.state[key];
            if (stateDef.type === 'number') {
              if (typeof val !== 'number') {
                throw new CompileError(`"${key}" needs a number`, item.ln);
              }
            } else if (stateDef.type === 'boolean') {
              if (typeof val !== 'boolean') {
                throw new CompileError(`"${key}" needs true or false`, item.ln);
              }
            } else if (stateDef.type === 'enum') {
              if (typeof val !== 'string' || !stateDef.options.includes(val)) {
                throw new CompileError(
                  `"${key}" must be one of ${stateDef.options.join(', ')}${typeof val === 'string' ? suggest(val, stateDef.options) : ''}`,
                  item.ln
                );
              }
            }
          }
          return { kind: 'set' as const, values: item.values };
        } else if (item.kind === 'animate') {
          if (!sceneIR) {
            throw new CompileError('animate needs a scene in this shot', item.ln);
          }
          for (const [key, val] of Object.entries(item.to)) {
            if (!(key in sceneIR.state)) {
              throw new CompileError(
                `"${key}" is not declared in this shot's scene${suggest(key, Object.keys(sceneIR.state))}`,
                item.ln
              );
            }
            const stateDef = sceneIR.state[key];
            if (stateDef.type !== 'number') {
              throw new CompileError(`"${key}" is not a number and cannot be animated`, item.ln);
            }
          }
          return {
            kind: 'animate' as const,
            to: item.to,
            dur: item.dur ?? 1000,
            ease: item.ease ?? 'easeInOut',
          };
        } else if (item.kind === 'line') {
          return {
            kind: 'line' as const,
            size: item.size,
            parts: item.parts,
          };
        }
        return { kind: 'pause' as const, seconds: item.seconds };
      });

      return {
        title: screen.title,
        ...(screen.say !== undefined && { say: screen.say }),
        items,
      };
    });

    return {
      id,
      title: shot.title,
      ...(shot.enter && { enter: { kind: 'zoom' as const, x: shot.enter.x, y: shot.enter.y } }),
      ...(sceneIR && { scene: sceneIR }),
      screens,
    };
  });

  const ir = {
    version: VIDEO_IR_VERSION,
    slug: root.slug,
    title,
    lang,
    subject,
    ...(lesson && { lesson }),
    shots,
  };

  const result = videoSchema.safeParse(ir);
  if (!result.success) {
    const first = result.error.issues[0];
    throw new CompileError(`invalid video IR: ${first.path.join('.')} - ${first.message}`);
  }
  return result.data;
}
