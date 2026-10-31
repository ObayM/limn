import type { Expr, PropMap, Stmt, SlideStmt, WorkedStep, WorkedStmt, ExerciseCommon } from './ast';
import type { SceneIR, PaneIR } from '@/engine/ir/types';
import {
  lessonSchema,
  mapBodyText,
  slideProse,
  slideScenes,
  LESSON_IR_VERSION,
} from '@/engine/ir/lesson';
import type { LessonIR, BlockIR, SceneBlockIR } from '@/engine/ir/lesson';
import { videoSchema, VIDEO_IR_VERSION } from '@/engine/ir/video';
import type { VideoIR } from '@/engine/ir/video';
import { BUILTINS, BUILTIN_NAMES, CONSTS } from '@/engine/expr';
import type { ExprIR, NumExpr } from '@/engine/expr';
import { sceneSchema } from '@/engine/ir/schema';
import { lex } from './lexer';
import { parseExprTokens } from './parser';
import { CompileError } from './errors';
import { memoryRefs, MEMORY_REF } from '@/engine/runtime/memory';
import { DRAG_MARK, LIVE_SPAN } from '@/engine/live';
import { lowerNew } from '@/engine/worked';
import { applyRoles, roleColor, isColorToken, COLOR_TOKENS, STANDARD_ROLES } from '@/engine/roles';
import type { Roles, ColorToken } from '@/engine/roles';
import { LESSON_DIFFICULTIES, LESSON_ICONS, LESSON_KINDS, SLIDE_BEATS } from './icons';
import { circuitNames, isPart } from '@/engine/circuit/parts';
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
  showmeDict,
  Attention,
  PaneLink,
  DECLARING,
  isClock,
  clockRead,
  pStr,
  pBool,
  pIdOrStr,
  pEnum,
  pStrList,
} from './emit/helpers';
import type { EmitCtx } from './emit/ctx';
import { EMITTERS } from './constructs';
import type { Emitter } from './constructs';
import { CIRCUIT_NAME, checkCircuit } from './constructs/circuit/check';
import { emitQuiz } from './constructs/exercises/quiz';
import { emitNumeric } from './constructs/exercises/numeric';
import { emitBuild } from './constructs/exercises/build';
import { emitHotspot } from './constructs/exercises/hotspot';
import { emitSketch } from './constructs/exercises/sketch';
import { emitMatch } from './constructs/exercises/match';
import { emitOrder } from './constructs/exercises/order';
import { emitEssay } from './constructs/exercises/essay';
import { emitSort } from './constructs/exercises/sort';
import { emitMoves } from './constructs/exercises/moves';
import { emitTable } from './constructs/exercises/table';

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
    flatOnly,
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

export const MAX_DETOUR_SLIDES = 3;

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
