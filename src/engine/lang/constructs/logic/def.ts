import type { Stmt } from '../../ast';
import type { CompileScope } from '../../emit/helpers';
import type { EmitCtx } from '../../emit/ctx';

export function emitDef(s: Extract<Stmt, { k: 'def' }>, _cScope: CompileScope, ctx: EmitCtx): void {
  ctx.macros.set(s.name, { params: s.params, body: s.body });
}
