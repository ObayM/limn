import type { Stmt } from '../../ast';
import type { CompileScope } from '../../emit/helpers';
import type { EmitCtx } from '../../emit/ctx';
import type { ParserCtx } from '../../parse/ctx';

export function emitDef(s: Extract<Stmt, { k: 'def' }>, _cScope: CompileScope, ctx: EmitCtx): void {
  ctx.macros.set(s.name, { params: s.params, body: s.body });
}

export function parseDef(p: ParserCtx, ln: number): Stmt {
  p.eat('IDENT', 'def');
  const name = p.eatIdent();
  p.eat('LP');
  const params: string[] = [];
  while (!p.check('RP') && !p.check('EOF')) {
    params.push(p.eatIdent());
    if (!p.check('RP')) p.eat('COMMA');
  }
  p.eat('RP');
  const body = p.parseBraceBlock();
  return { k: 'def', name, params, body, ln };
}
