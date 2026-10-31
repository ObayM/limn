import type { Stmt } from '../../ast';
import { CompileError } from '../../errors';
import { evalId, known, propNum } from '../../emit/helpers';
import type { CompileScope } from '../../emit/helpers';
import type { EmitCtx } from '../../emit/ctx';

export function emitPolygon(
  s: Extract<Stmt, { k: 'polygon' }>,
  cScope: CompileScope,
  ctx: EmitCtx
): void {
  known('polygon', s.props, s.ln);
  const id = evalId(s.id, cScope, s.ln);
  const points = s.pts.map((pt) => {
    if (pt.k !== 'tuple' || pt.items.length < 2)
      throw new CompileError('polygon point must be (x, y)', s.ln);
    return [ctx.lowerR(pt.items[0], cScope, s.ln), ctx.lowerR(pt.items[1], cScope, s.ln)] as [
      string | number,
      string | number,
    ];
  });
  const obj: any = { id, type: 'polygon', points };
  const rotate = ctx.propLowerR(s.props, 'rotate', cScope, s.ln);
  if (rotate != null) obj.rotate = rotate;
  const opacity = propNum(s.props, 'opacity', s.ln, cScope);
  if (opacity != null) obj.opacity = opacity;
  ctx.applyCommon(obj, s.props, cScope, s.ln);
  ctx.ir.objects.push(obj);
}
