import type { Stmt } from '../../ast';
import { compileEval } from '../../emit/helpers';
import type { CompileScope } from '../../emit/helpers';
import type { EmitCtx } from '../../emit/ctx';
import type { ParserCtx } from '../../parse/ctx';

export function emitBool(
  s: Extract<Stmt, { k: 'bool_d' }>,
  cScope: CompileScope,
  ctx: EmitCtx
): void {
  ctx.declare(s.name, { type: 'boolean', init: Boolean(compileEval(s.init, cScope, s.ln)) }, s.ln);
}

export function parseBoolDecl(p: ParserCtx, ln: number): Stmt {
  p.eat('IDENT', 'bool');
  const name = p.eatIdent();
  p.eat('ASSIGN');
  const init = p.parseExpr();
  p.endStmt();
  return { k: 'bool_d', name, init, ln };
}
