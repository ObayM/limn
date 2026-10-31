import type { Stmt } from '../../ast';
import { CompileError } from '../../errors';
import { branchIR } from '../../emit/helpers';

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
