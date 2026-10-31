import type { Stmt } from '../../ast';
import { compileEval } from '../../emit/helpers';
import type { CompileScope } from '../../emit/helpers';
import type { EmitCtx } from '../../emit/ctx';
import type { ParserCtx } from '../../parse/ctx';

export function emitLet(s: Extract<Stmt, { k: 'let' }>, cScope: CompileScope, ctx: EmitCtx): void {
  (cScope as any)[s.name] = compileEval(s.value, cScope);
}

export function parseLet(p: ParserCtx, ln: number): Stmt {
  p.eat('IDENT', 'let');
  const name = p.eatIdent();
  p.eat('ASSIGN');
  const value = p.parseExpr();
  p.endStmt();
  return { k: 'let', name, value, ln };
}
