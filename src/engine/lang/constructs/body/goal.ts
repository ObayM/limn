import type { Expr, Stmt, ExerciseCommon } from '../../ast';
import type { SceneIR } from '@/engine/ir/types';
import { BUILTINS, CONSTS } from '@/engine/expr';
import { CompileError } from '../../errors';
import {
  suggest,
  unknownFunction,
  notDefined,
  cNum,
  asIR,
  lower,
  showmeDict,
  isClock,
  clockRead,
  pStr,
  pStrList,
} from '../../emit/helpers';
import type { ParserCtx } from '../../parse/ctx';
import { checkFnCall, expandCalls, fnAsName } from '../../emit/fns';
import type { Fns } from '../../emit/fns';

export function validateGoalIds(expr: Expr, allowed: string[], ln: number, fns?: Fns): void {
  const walk = (e: Expr): void => {
    switch (e.k) {
      case 'id': {
        if (allowed.includes(e.name) || e.name in CONSTS) return;
        fnAsName(e.name, fns, ln);
        const cands = [...allowed, ...Object.keys(CONSTS)];
        throw new CompileError(notDefined(e.name, cands), ln);
      }
      case 'un':
        return walk(e.e);
      case 'bin':
        walk(e.l);
        walk(e.r);
        return;
      case 'call':
        if (!(fns && checkFnCall(e, fns, ln)) && !(e.fn in BUILTINS)) {
          throw new CompileError(unknownFunction(e.fn), ln);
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

export function emitGoal(
  s: Extract<Stmt, { k: 'goal' }>,
  allowedIds: string[],
  state: NonNullable<SceneIR['state']>,
  fns: Fns = new Map()
) {
  const whenExpr = s.props.get('when');
  if (!whenExpr || whenExpr === true) throw new CompileError('goal needs a when: condition', s.ln);
  validateGoalIds(whenExpr, allowedIds, s.ln, fns);
  const when = expandCalls(asIR(lower(whenExpr, {})), fns, s.ln);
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

export function emitReadingAt(
  at: Expr,
  state: NonNullable<SceneIR['state']>,
  ln: number
): Record<string, number | boolean | string> {
  const set = showmeDict(at, ln) ?? {};
  for (const [k, v] of Object.entries(set)) {
    const sv = state[k];
    if (!sv)
      throw new CompileError(
        `reading: at { ${k} } is not defined here${suggest(k, Object.keys(state))}`,
        ln
      );
    if (isClock(sv)) throw new CompileError(`reading: at can't set "${k}": "${k}" is a clock`, ln);
    if (sv.type === 'enum') {
      if (typeof v !== 'string')
        throw new CompileError(
          `reading: at { ${k} } is a choice, so give it one of its options in quotes`,
          ln
        );
      if (!sv.options.includes(v))
        throw new CompileError(
          `reading: at { ${k} } has no option "${v}"${suggest(v, sv.options)}`,
          ln
        );
    } else if (typeof v !== (sv.type === 'boolean' ? 'boolean' : 'number'))
      throw new CompileError(
        `reading: at { ${k} } is a ${sv.type}, so give it ${sv.type === 'boolean' ? 'true or false' : 'a number'}`,
        ln
      );
  }
  return set;
}

export function exerciseShowme(common: ExerciseCommon, scene: SceneIR | undefined) {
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

export function parseGoal(p: ParserCtx, ln: number): Stmt {
  p.eat('IDENT', 'goal');
  const prompt = p.eatStr();
  const props = p.parsePropsBlock();
  p.endStmt();
  return { k: 'goal', prompt, props, ln };
}
