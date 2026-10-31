import type { Stmt } from '../../ast';
import { compileEval } from '../../emit/helpers';
import type { CompileScope } from '../../emit/helpers';
import type { EmitCtx } from '../../emit/ctx';

export function emitBool(
  s: Extract<Stmt, { k: 'bool_d' }>,
  cScope: CompileScope,
  ctx: EmitCtx
): void {
  ctx.declare(s.name, { type: 'boolean', init: Boolean(compileEval(s.init, cScope)) }, s.ln);
}
