import type { Stmt } from '../../ast';
import { CompileError } from '../../errors';
import { cNum, asIR, evalId, known } from '../../emit/helpers';
import type { CompileScope } from '../../emit/helpers';
import type { EmitCtx } from '../../emit/ctx';

export function emitCut(s: Extract<Stmt, { k: 'cut' }>, cScope: CompileScope, ctx: EmitCtx): void {
  if (ctx.circuit || ctx.ir.space?.type !== 'plane')
    throw new CompileError('a cut only works inside a scene plane', s.ln);
  known('cut', s.props, s.ln);
  const show = s.props.get('show');
  const count = s.props.get('count');
  ctx.cuts.push({
    id: evalId(s.id, cScope, s.ln),
    gas: evalId(s.gasId, cScope, s.ln),
    x: cNum(s.at, cScope, s.ln),
    ...(show && show !== true && { show: asIR(ctx.lowerR(show, cScope, s.ln)) }),
    ...(count && count !== true && { count: asIR(ctx.lowerR(count, cScope, s.ln)) }),
    ln: s.ln,
  });
}
