import type { Stmt, QuizOption, ExerciseCommon } from '../../ast';
import { CompileError } from '../../errors';
import { branchIR } from '../../emit/helpers';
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

export function parseMoves(p: ParserCtx, ln: number): Stmt {
  p.eat('IDENT', 'moves');
  p.eat('LC');
  p.skipNL();
  let start: string | null = null;
  const steps: { result: string; options: QuizOption[]; ln: number }[] = [];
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

export function parseMoveOptions(p: ParserCtx): QuizOption[] {
  p.eat('LC');
  p.skipNL();
  const options: QuizOption[] = [];
  while (!p.check('RC') && !p.check('EOF')) {
    if (!p.check('MINUS') && !p.check('STAR')) {
      const t = p.peek();
      throw new CompileError('a move lists its choices as * "right" and - "wrong"', t.line, t.col);
    }
    const correct = p.check('STAR');
    p.pos++;
    const text = p.eatStr();
    let why: string | undefined;
    if (p.check('LC')) {
      const w = p.parsePropsBlock().get('why');
      if (w && w !== true && w.k === 'str') why = w.v;
    }
    options.push({ text, correct, why });
    p.endStmt();
  }
  p.eat('RC');
  return options;
}
