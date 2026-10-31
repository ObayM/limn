import type { Stmt, IfCase } from '../../ast';
import { cBool } from '../../emit/helpers';
import type { CompileScope } from '../../emit/helpers';
import type { EmitCtx } from '../../emit/ctx';
import type { ParserCtx } from '../../parse/ctx';
import { parseOr } from '../../parse/expr';

export function emitIf(s: Extract<Stmt, { k: 'if_s' }>, cScope: CompileScope, ctx: EmitCtx): void {
  for (const { cond, body } of s.cases) {
    const take = cBool(cond, cScope, s.ln);
    if (take) {
      ctx.run(body, { ...cScope });
      return;
    }
  }
  if (s.elseBody) ctx.run(s.elseBody, { ...cScope });
}

export function parseIf(p: ParserCtx, ln: number): Stmt {
  const cases: IfCase[] = [];
  let elseBody: Stmt[] | null = null;

  p.eat('IDENT', 'if');
  const cond = parseOr(p);
  cases.push({ cond, body: p.parseBraceBlock() });

  while (true) {
    p.skipNL();
    if (p.at('elif')) {
      p.pos++;
      const c = parseOr(p);
      cases.push({ cond: c, body: p.parseBraceBlock() });
    } else if (p.at('else')) {
      p.pos++;
      elseBody = p.parseBraceBlock();
      break;
    } else break;
  }
  return { k: 'if_s', cases, elseBody, ln };
}
