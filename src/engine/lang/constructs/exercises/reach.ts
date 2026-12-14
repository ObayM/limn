import type { Expr, Stmt, ExerciseCommon, ReachMiss } from '../../ast';
import type { SceneIR } from '@/engine/ir/types';
import { holds, reachStart, type ReachCondition, type ReachValue } from '@/engine/checks/reach';
import { CompileError } from '../../errors';
import { branchIR, cNum, suggest } from '../../emit/helpers';
import type { ParserCtx } from '../../parse/ctx';
import { parseCommonLine } from './common';

const WORDS = ['ask', 'goal', 'miss', 'hint'];
const FORM = '{ name: value, ... }, where a value is a number, true/false or a range [lo, hi]';
const EPS = 1e-6;

function number(e: Expr, what: string, ln: number): number {
  if (e.k === 'bool' || e.k === 'str')
    throw new CompileError(`${what} takes a number, a bool or a range, like ${FORM}`, ln);
  return cNum(e, {}, ln);
}

function reachValue(name: string, e: Expr, what: string, ln: number): ReachValue {
  const at = `${what} "${name}"`;
  if (e.k === 'bool') return e.v;
  if (e.k !== 'list') return number(e, at, ln);
  if (e.items.length !== 2) throw new CompileError(`${at}: a range is two numbers, [lo, hi]`, ln);
  const [lo, hi] = e.items.map((item) => number(item, `${at}: a range`, ln));
  if (lo > hi)
    throw new CompileError(
      `${at}: the range [${lo}, ${hi}] runs backwards, write [${hi}, ${lo}]`,
      ln
    );
  return [lo, hi];
}

function reachCondition(e: Expr, what: string, ln: number): ReachCondition {
  if (e.k !== 'dict' || !e.entries.length)
    throw new CompileError(`${what} takes the state to reach, like ${FORM}`, ln);
  const out: ReachCondition = {};
  for (const [name, value] of e.entries) {
    if (name in out)
      throw new CompileError(`${what} names "${name}" twice, keep one value for it`, ln);
    out[name] = reachValue(name, value, what, ln);
  }
  return out;
}

export function parseReach(p: ParserCtx, ln: number): Stmt {
  p.eat('IDENT', 'reach');
  p.eat('LC');
  p.skipNL();
  let goal: { values: ReachCondition; ln: number } | null = null;
  const misses: ReachMiss[] = [];
  const common: ExerciseCommon = { ask: '', hints: [] };
  while (!p.check('RC') && !p.check('EOF')) {
    if (parseCommonLine(p, common)) continue;
    const t = p.peek();
    if (p.at('goal')) {
      p.pos++;
      if (goal)
        throw new CompileError('reach has one goal: { ... }; put every name in it', t.line, t.col);
      p.eat('COLON');
      goal = { values: reachCondition(p.parseExpr(), 'goal', t.line), ln: t.line };
      p.endStmt();
    } else if (p.at('miss')) {
      p.pos++;
      const when = reachCondition(p.parseExpr(), 'miss', t.line);
      const miss: ReachMiss = { when, why: p.eatStr(), ln: t.line };
      if (p.check('ARROW')) {
        p.pos++;
        const slide = p.eatStr();
        const retry = p.at('retry');
        if (retry) p.pos++;
        miss.onwrong = { slide, retry };
      }
      misses.push(miss);
      p.endStmt();
    } else {
      const what = t.type === 'IDENT' ? `"${t.raw}"` : t.type;
      const hint = t.type === 'IDENT' ? suggest(t.raw, WORDS) : '';
      throw new CompileError(
        `unexpected ${what} in reach${hint}. Use ask, goal, miss, hint and !; the target is goal: ${FORM}`,
        t.line,
        t.col
      );
    }
  }
  p.eat('RC');
  return { k: 'reach', goal, misses, common, ln };
}

export function emitReach(s: Extract<Stmt, { k: 'reach' }>) {
  if (!s.common.ask) throw new CompileError('reach needs an ask "..."', s.ln);
  if (!s.goal)
    throw new CompileError(
      `reach needs a goal: the state the learner moves the scene to, goal: ${FORM}`,
      s.ln
    );
  return {
    kind: 'reach' as const,
    prompt: s.common.ask,
    goal: s.goal.values,
    ...(s.misses.length && {
      misses: s.misses.map((m) => ({
        when: m.when,
        why: m.why,
        ...(m.onwrong && { onwrong: branchIR(m.onwrong) }),
      })),
    }),
    hints: s.common.hints,
    ...(s.common.explanation && { explanation: s.common.explanation }),
    ...(s.common.skill && { skill: s.common.skill }),
    ...(s.common.onwrong && { onwrong: branchIR(s.common.onwrong) }),
  };
}

type Var = SceneIR['state'][string];
type Kept = { scene: SceneIR; state: Record<string, Var>; steps: number };

const roundOff = (n: number) => String(+n.toPrecision(12));
const rangeText = (min: number | undefined, max: number | undefined) =>
  `[${min === undefined ? '' : roundOff(min)}, ${max === undefined ? '' : roundOff(max)}]`;

function movable(scene: SceneIR): Record<string, Var> {
  return Object.fromEntries(
    Object.entries(scene.state).filter(
      ([, def]) => def.type === 'boolean' || (def.type === 'number' && def.clock === undefined)
    )
  );
}

function checkKey(what: string, name: string, value: ReachValue, kept: Kept, ln: number) {
  const { scene, state, steps } = kept;
  const def = state[name];
  const names = [...Object.keys(state), ...(steps ? ['step'] : [])];
  if (!def && !(name === 'step' && steps)) {
    const other = scene.state[name];
    if (other?.type === 'enum')
      throw new CompileError(
        `${what} "${name}" is a choice, and reach takes number params and bools. Check the choice with a numeric param or a bool instead`,
        ln
      );
    if (other)
      throw new CompileError(
        `${what} "${name}" is a clock that moves on its own, so the learner can't put it anywhere`,
        ln
      );
    throw new CompileError(
      `${what} "${name}" is not a number param or bool of this slide's scene${suggest(name, names)}${
        names.length
          ? `. Its names are ${names.join(', ')}`
          : '. The scene has no number param or bool to move; declare one (param n = 0 { range: [0, 8], step: 1 }, bool on = false) and a control for it'
      }${name === 'step' ? '. step needs the scene to have step "..." { ... } beats' : ''}`,
      ln
    );
  }
  if (!def) {
    if (typeof value !== 'number' || !Number.isInteger(value) || value < 1 || value > steps)
      throw new CompileError(
        `${what} step takes a whole step number from 1 to ${steps} (the scene has ${steps} step${steps === 1 ? '' : 's'}), not ${JSON.stringify(value)}`,
        ln
      );
    return;
  }
  if (def.type === 'boolean') {
    if (typeof value !== 'boolean')
      throw new CompileError(`${what} "${name}" is a bool, so give it true or false`, ln);
    return;
  }
  if (typeof value === 'boolean')
    throw new CompileError(
      `${what} "${name}" is a number param, so give it a number or a range [lo, hi], not true or false`,
      ln
    );
}

function checkGoal(
  name: string,
  value: number | [number, number],
  def: Extract<Var, { type: 'number' }>,
  ln: number
) {
  const { min, max, step } = def;
  const [lo, hi] = Array.isArray(value) ? value : [value, value];
  if ((min !== undefined && hi < min) || (max !== undefined && lo > max))
    throw new CompileError(
      `goal "${name}": ${JSON.stringify(value)} is outside the param's range ${rangeText(min, max)}, so the learner can never get there. Pick a value inside the range`,
      ln
    );
  if (Array.isArray(value)) return;
  if (!step) {
    const near = Math.round(value);
    throw new CompileError(
      `goal "${name}": ${value} can't be hit exactly, because ${name} has no step and the learner lands anywhere in its range. Ask for a range like ${name}: [${near - 1}, ${near + 1}], or give the param a step (param ${name} = ${def.init} { range: ${rangeText(min, max)}, step: 1 })`,
      ln
    );
  }
  const from = min ?? 0;
  const steps = (value - from) / step;
  if (Math.abs(steps - Math.round(steps)) <= EPS) return;
  const below = from + Math.floor(steps) * step;
  const near = [below, below + step]
    .filter((v) => max === undefined || v <= max + EPS)
    .map(roundOff);
  throw new CompileError(
    `goal "${name}": ${value} can't be landed on. ${name} moves in steps of ${roundOff(step)} from ${roundOff(from)}, so the nearest values are ${near.join(' and ')}. Ask for one of those, or a range like ${name}: [${roundOff(below)}, ${roundOff(below + step)}]`,
    ln
  );
}

export function reachOnScene(s: Extract<Stmt, { k: 'reach' }>, scene: SceneIR | undefined) {
  if (!scene)
    throw new CompileError(
      "reach asks the learner to move the slide's scene into a target state, and this slide has none. Put a scene with a param, a bool or steps in it on the same slide",
      s.ln
    );
  const goal = s.goal!;
  const kept: Kept = { scene, state: movable(scene), steps: scene.timeline?.length ?? 0 };
  const { state, steps } = kept;
  const conditions: [string, ReachCondition, number][] = [
    ['goal', goal.values, goal.ln],
    ...s.misses.map((m): [string, ReachCondition, number] => ['miss', m.when, m.ln]),
  ];
  for (const [what, cond, ln] of conditions)
    for (const [name, value] of Object.entries(cond)) checkKey(what, name, value, kept, ln);
  for (const [name, value] of Object.entries(goal.values)) {
    const def = state[name];
    if (def?.type === 'number' && typeof value !== 'boolean') checkGoal(name, value, def, goal.ln);
  }
  const start = reachStart(scene);
  if (holds(goal.values, start))
    throw new CompileError(
      `the goal already holds when the scene starts (${Object.entries(start)
        .map(([k, v]) => `${k} = ${v}`)
        .join(
          ', '
        )}), so the learner would be right before touching anything. Change the goal, or start the scene somewhere else`,
      goal.ln
    );
}
