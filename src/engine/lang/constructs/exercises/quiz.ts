import type { Stmt } from '../../ast';
import { CompileError } from '../../errors';
import { cNum, branchIR } from '../../emit/helpers';

export function emitQuiz(s: Extract<Stmt, { k: 'quiz' }>) {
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
