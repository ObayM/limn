import type { Stmt } from '../../ast';
import { CompileError } from '../../errors';

export function emitSort(s: Extract<Stmt, { k: 'sort' }>) {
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
