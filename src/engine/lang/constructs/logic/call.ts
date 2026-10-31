import type { Stmt, Expr } from '../../ast';
import { CompileError } from '../../errors';
import { compileEval } from '../../emit/helpers';
import type { CompileScope } from '../../emit/helpers';
import type { EmitCtx } from '../../emit/ctx';
import type { ParserCtx } from '../../parse/ctx';

export function emitCall(
  s: Extract<Stmt, { k: 'call_s' }>,
  cScope: CompileScope,
  ctx: EmitCtx
): void {
  const macro = ctx.macros.get(s.fn);
  if (!macro) throw new CompileError(`undefined macro "${s.fn}"`, s.ln);
  if (s.args.length !== macro.params.length) {
    throw new CompileError(
      `"${s.fn}" expects ${macro.params.length} args, got ${s.args.length}`,
      s.ln
    );
  }
  const callScope: CompileScope = { ...cScope };
  for (let i = 0; i < macro.params.length; i++) {
    callScope[macro.params[i]] = compileEval(s.args[i], cScope);
  }
  ctx.run(macro.body, callScope);
}

export function parseCallStmt(p: ParserCtx, ln: number): Stmt {
  const fn = p.eatIdent();
  p.eat('LP');
  const args: Expr[] = [];
  while (!p.check('RP') && !p.check('EOF')) {
    args.push(p.parseExpr());
    if (!p.check('RP')) p.eat('COMMA');
  }
  p.eat('RP');
  p.endStmt();
  return { k: 'call_s', fn, args, ln };
}
