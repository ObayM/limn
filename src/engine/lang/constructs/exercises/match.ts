import type { Stmt } from '../../ast';
import { CompileError } from '../../errors';
import { suggest, branchIR } from '../../emit/helpers';

export function emitMatch(s: Extract<Stmt, { k: 'match' }>) {
  if (!s.common.ask) throw new CompileError('match needs an ask "..."', s.ln);
  if (s.pairs.length < 2) throw new CompileError('match needs at least 2 pair lines', s.ln);
  const pairs = s.pairs.map(([l, r]) => {
    if (l.k !== 'str') throw new CompileError('pair left side must be a string', s.ln);
    if (r.k !== 'str') throw new CompileError('pair right side must be a string', s.ln);
    return { left: l.v, right: r.v };
  });
  const lefts = pairs.map((p) => p.left);
  const rights = [...pairs.map((p) => p.right), ...s.decoys];
  const misses = s.misses.map((m) => {
    if (!lefts.includes(m.left))
      throw new CompileError(
        `miss "${m.left}": no pair has that left side${suggest(m.left, lefts)}`,
        m.ln
      );
    if (!rights.includes(m.right))
      throw new CompileError(
        `miss -> "${m.right}": that isn't one of the right-hand options${suggest(m.right, rights)}`,
        m.ln
      );
    if (pairs.some((p) => p.left === m.left && p.right === m.right))
      throw new CompileError(
        `miss "${m.left}" -> "${m.right}" is the correct pairing, not a mistake`,
        m.ln
      );
    return {
      left: m.left,
      right: m.right,
      why: m.why,
      ...(m.onwrong && { onwrong: branchIR(m.onwrong) }),
    };
  });
  return {
    kind: 'match' as const,
    prompt: s.common.ask,
    pairs,
    ...(s.decoys.length && { decoys: s.decoys }),
    ...(misses.length && { misses }),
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
