import type { Stmt, ExerciseCommon } from '../../ast';
import { CompileError } from '../../errors';
import type { ParserCtx } from '../../parse/ctx';
import { parseCommonLine } from './common';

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

export function parseSort(p: ParserCtx, ln: number): Stmt {
  p.eat('IDENT', 'sort');
  p.eat('LC');
  p.skipNL();
  const bins: { label: string; items: string[] }[] = [];
  const common: ExerciseCommon = { ask: '', hints: [] };
  while (!p.check('RC') && !p.check('EOF')) {
    if (parseCommonLine(p, common)) continue;
    if (p.at('bin')) {
      p.pos++;
      const label = p.eatStr();
      p.eat('COLON');
      bins.push({ label, items: p.parseStrList() });
      p.endStmt();
    } else {
      const t = p.peek();
      const what = t.type === 'IDENT' ? `"${t.raw}"` : t.type;
      throw new CompileError(`unexpected ${what} in sort - use ask/bin/hint/!`, t.line, t.col);
    }
  }
  p.eat('RC');
  return { k: 'sort', bins, common, ln };
}
