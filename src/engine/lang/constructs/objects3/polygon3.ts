import type { Stmt } from '../../ast';
import { evalId, known, propNum, propStr } from '../../emit/helpers';
import type { CompileScope } from '../../emit/helpers';
import type { EmitCtx } from '../../emit/ctx';

export function emitPolygon3(
  s: Extract<Stmt, { k: 'polygon3' }>,
  cScope: CompileScope,
  ctx: EmitCtx
): void {
  known('polygon3', s.props, s.ln);
  const id = evalId(s.id, cScope, s.ln);
  const points = s.pts.map((pt) => ctx.lowerTripleR(pt, cScope, s.ln));
  const obj: any = { id, type: 'polygon3', points };
  const opacity = propNum(s.props, 'opacity', s.ln, cScope);
  if (opacity != null) obj.opacity = opacity;
  const fill = propStr(s.props, 'fill', cScope);
  if (fill) obj.fill = fill;
  ctx.applyCommon(obj, s.props, cScope, s.ln);
  ctx.ir.objects.push(obj);
}
