import type { Stmt, ExerciseCommon } from '../../ast';
import { CompileError } from '../../errors';
import type { ParserCtx } from '../../parse/ctx';
import { parseCommonLine } from './common';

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

export function parseEssay(p: ParserCtx, ln: number): Stmt {
  p.eat('IDENT', 'essay');
  p.eat('LC');
  p.skipNL();
  const parts: string[] = [];
  const common: ExerciseCommon = { ask: '', hints: [] };
  while (!p.check('RC') && !p.check('EOF')) {
    if (parseCommonLine(p, common)) continue;
    if (p.check('PROSE')) {
      parts.push(p.peek().raw);
      p.pos++;
      p.skipNL();
    } else {
      const t = p.peek();
      const what = t.type === 'IDENT' ? `"${t.raw}"` : t.type;
      throw new CompileError(
        `unexpected ${what} in essay - use ask, > lines for the model answer, hint and !`,
        t.line,
        t.col
      );
    }
  }
  p.eat('RC');
  return { k: 'essay', model: parts.join('\n'), common, ln };
}
