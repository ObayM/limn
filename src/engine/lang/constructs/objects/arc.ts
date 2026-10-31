import type { Stmt } from '../../ast';
import { CompileError } from '../../errors';
import { evalId, known } from '../../emit/helpers';
import type { CompileScope } from '../../emit/helpers';
import type { EmitCtx } from '../../emit/ctx';

export function emitArc(s: Extract<Stmt, { k: 'arc' }>, cScope: CompileScope, ctx: EmitCtx): void {
  known('arc', s.props, s.ln);
  const id = evalId(s.id, cScope, s.ln);
  const [x, y] = ctx.lowerPairR(s.center, cScope, s.ln);
  const r = ctx.propLowerR(s.props, 'r', cScope, s.ln);
  const start = ctx.propLowerR(s.props, 'from', cScope, s.ln);
  const end = ctx.propLowerR(s.props, 'to', cScope, s.ln);
  if (r == null) throw new CompileError('arc needs an r: prop', s.ln);
  if (start == null || end == null) throw new CompileError('arc needs from: and to: props', s.ln);
  const obj: any = { id, type: 'arc', x, y, r, start, end };
  ctx.applyCommon(obj, s.props, cScope, s.ln);
  ctx.ir.objects.push(obj);
}
