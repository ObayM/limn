import type { Stmt } from '../../ast';
import { CompileError } from '../../errors';

export function emitEssay(s: Extract<Stmt, { k: 'essay' }>) {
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
