import type { Stmt } from '../../ast';
import { cBool } from '../../emit/helpers';
import type { CompileScope } from '../../emit/helpers';
import type { EmitCtx } from '../../emit/ctx';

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
