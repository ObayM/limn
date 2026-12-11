import type { Stmt, MoveOption, ExerciseCommon } from '../../ast';
import type { SceneIR } from '@/engine/ir/types';
import { CompileError } from '../../errors';
import { branchIR, cNum, isClock, suggest } from '../../emit/helpers';
import type { ParserCtx } from '../../parse/ctx';
import { parseCommonLine } from './common';

export function emitMoves(s: Extract<Stmt, { k: 'moves' }>) {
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
    const right = st.options.find((o) => o.correct)!;
    if (right.then)
      throw new CompileError(
        "then: says what happens after a wrong choice; the right choice's result is the move's own line, so drop then: here",
        right.ln
      );
    return {
      result: st.result,
      options: st.options.map((o) => ({
        text: o.text,
        ...(o.why && { why: o.why }),
        ...(o.then && { then: o.then }),
      })),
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

export function parseMoves(p: ParserCtx, ln: number): Stmt {
  p.eat('IDENT', 'moves');
  p.eat('LC');
  p.skipNL();
  let start: string | null = null;
  const steps: { result: string; options: MoveOption[]; ln: number }[] = [];
  const common: ExerciseCommon = { ask: '', hints: [] };
  while (!p.check('RC') && !p.check('EOF')) {
    if (parseCommonLine(p, common)) continue;
    if (p.at('from')) {
      p.pos++;
      start = p.eatStr();
      p.endStmt();
    } else if (p.at('move')) {
      const mln = p.peek().line;
      p.pos++;
      const result = p.eatStr();
      steps.push({ result, options: parseMoveOptions(p), ln: mln });
      p.skipNL();
    } else {
      const t = p.peek();
      const what = t.type === 'IDENT' ? `"${t.raw}"` : t.type;
      throw new CompileError(
        `unexpected ${what} in moves - use ask/from/move/hint/!`,
        t.line,
        t.col
      );
    }
  }
  p.eat('RC');
  return { k: 'moves', start, steps, common, ln };
}

const CHOICE_PROPS = ['why', 'then', 'set'];
const IGNORED_PROPS = ['onwrong', 'retry'];

export function parseMoveOptions(p: ParserCtx): MoveOption[] {
  p.eat('LC');
  p.skipNL();
  const options: MoveOption[] = [];
  while (!p.check('RC') && !p.check('EOF')) {
    if (!p.check('MINUS') && !p.check('STAR')) {
      const t = p.peek();
      throw new CompileError('a move lists its choices as * "right" and - "wrong"', t.line, t.col);
    }
    const ln = p.peek().line;
    const correct = p.check('STAR');
    p.pos++;
    const text = p.eatStr();
    const option: MoveOption = { text, correct, ln };
    if (p.check('LC')) {
      const props = p.parsePropsBlock();
      for (const [k, v] of props) {
        if (IGNORED_PROPS.includes(k)) continue;
        if (!CHOICE_PROPS.includes(k))
          throw new CompileError(
            `a choice takes why:, then: and set:, not ${k}:${suggest(k, CHOICE_PROPS)}`,
            ln
          );
        if (k === 'set') {
          if (v === true || v.k !== 'dict')
            throw new CompileError(
              'set: takes the scene values to change, like set: { hr: 132 }',
              ln
            );
          option.set = v;
        } else if (v === true || v.k !== 'str')
          throw new CompileError(`${k}: takes text in quotes`, ln);
        else option[k as 'why' | 'then'] = v.v;
      }
    }
    options.push(option);
    p.endStmt();
  }
  p.eat('RC');
  return options;
}

type Moves = ReturnType<typeof emitMoves>;
type Value = number | boolean | string;

export function movesOnScene(
  ex: Moves,
  s: Extract<Stmt, { k: 'moves' }>,
  scene: SceneIR | undefined
): Moves {
  const sets = s.steps.flatMap((st) => st.options.filter((o) => o.set));
  if (!sets.length) return ex;
  if (!scene)
    throw new CompileError(
      'set: changes the scene, and this slide has none. Send the scene with the moves, or drop set:',
      sets[0].ln
    );
  const state = scene.state ?? {};
  return {
    ...ex,
    steps: ex.steps.map((st, i) => ({
      ...st,
      options: st.options.map((o, j) => {
        const src = s.steps[i].options[j];
        return src.set ? { ...o, set: sceneSet(src.set, state, src.ln) } : o;
      }),
    })),
  };
}

function sceneSet(
  dict: NonNullable<MoveOption['set']>,
  state: NonNullable<SceneIR['state']>,
  ln: number
) {
  const out: Record<string, Value> = {};
  const names = Object.keys(state);
  for (const [k, e] of dict.entries) {
    const sv = state[k];
    if (!sv)
      throw new CompileError(
        `set: "${k}" is not in the scene${suggest(k, names)}${names.length ? `; it has ${names.join(', ')}` : ''}`,
        ln
      );
    if (isClock(sv)) throw new CompileError(`set: can't change "${k}", it is a clock`, ln);
    const v: Value = e.k === 'str' || e.k === 'bool' ? e.v : cNum(e, {}, ln);
    if (sv.type === 'enum') {
      if (typeof v !== 'string' || !sv.options.includes(v))
        throw new CompileError(
          `set: "${k}" is a choice, so give it one of ${sv.options.map((o) => `"${o}"`).join(', ')}${typeof v === 'string' ? suggest(v, sv.options) : ''}`,
          ln
        );
    } else if (typeof v !== (sv.type === 'boolean' ? 'boolean' : 'number'))
      throw new CompileError(
        `set: "${k}" is a ${sv.type === 'boolean' ? 'bool' : 'number'}, so give it ${sv.type === 'boolean' ? 'true or false' : 'a number'}`,
        ln
      );
    out[k] = v;
  }
  return out;
}
