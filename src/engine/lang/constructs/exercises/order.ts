import type { Stmt } from '../../ast';
import { CompileError } from '../../errors';

export function emitOrder(s: Extract<Stmt, { k: 'order' }>) {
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
