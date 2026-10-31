import type { Stmt } from '../../ast';
import { compileEval } from '../../emit/helpers';
import type { CompileScope } from '../../emit/helpers';
import type { EmitCtx } from '../../emit/ctx';

export function emitLet(s: Extract<Stmt, { k: 'let' }>, cScope: CompileScope, ctx: EmitCtx): void {
  (cScope as any)[s.name] = compileEval(s.value, cScope);
}
