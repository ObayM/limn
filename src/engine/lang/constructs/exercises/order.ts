import type { Stmt, ExerciseCommon } from '../../ast';
import { CompileError } from '../../errors';
import type { ParserCtx } from '../../parse/ctx';
import { parseCommonLine } from './common';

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

export function parseOrder(p: ParserCtx, ln: number): Stmt {
  p.eat('IDENT', 'order');
  p.eat('LC');
  p.skipNL();
  const orderItems: string[] = [];
  const decoys: string[] = [];
  const common: ExerciseCommon = { ask: '', hints: [] };
  while (!p.check('RC') && !p.check('EOF')) {
    if (parseCommonLine(p, common)) continue;
    if (p.at('item')) {
      p.pos++;
      orderItems.push(p.eatStr());
      p.endStmt();
    } else if (p.at('decoy')) {
      p.pos++;
      decoys.push(p.eatStr());
      p.endStmt();
    } else {
      const t = p.peek();
      const what = t.type === 'IDENT' ? `"${t.raw}"` : t.type;
      throw new CompileError(
        `unexpected ${what} in order - use ask/item/decoy/hint/!`,
        t.line,
        t.col
      );
    }
  }
  p.eat('RC');
  return { k: 'order', items: orderItems, decoys, common, ln };
}
