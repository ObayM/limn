import type { Stmt } from '../../ast';
import { CompileError } from '../../errors';
import { evalId, known, propNum, propStr } from '../../emit/helpers';
import type { CompileScope } from '../../emit/helpers';
import type { EmitCtx } from '../../emit/ctx';
import type { ParserCtx } from '../../parse/ctx';

export function emitPlane3(
  s: Extract<Stmt, { k: 'plane3' }>,
  cScope: CompileScope,
  ctx: EmitCtx
): void {
  known('plane3', s.props, s.ln);
  ctx.fits('plane3', s.props, s.ln);
  const id = evalId(s.id, cScope, s.ln);
  const normal = s.props.get('normal');
  const through = s.props.get('through');
  if (!normal || normal === true) throw new CompileError('plane3 needs a normal: (a, b, c)', s.ln);
  if (!through || through === true)
    throw new CompileError('plane3 needs a through: (x, y, z) point on it', s.ln);
  const [nx, ny, nz] = ctx.lowerTripleR(normal, cScope, s.ln);
  if ([nx, ny, nz].every((v) => v === 0))
    throw new CompileError('plane3 normal cannot be the zero vector', s.ln);
  const obj: any = {
    id,
    type: 'plane3',
    nx,
    ny,
    nz,
    through: ctx.lowerTripleR(through, cScope, s.ln),
  };
  const size = propNum(s.props, 'size', s.ln, cScope);
  if (size != null) obj.size = size;
  const opacity = propNum(s.props, 'opacity', s.ln, cScope);
  if (opacity != null) obj.opacity = opacity;
  const fill = propStr(s.props, 'fill', cScope);
  if (fill) obj.fill = fill;
  const label = propStr(s.props, 'label', cScope);
  if (label) obj.label = ctx.liveText(label, cScope, s.ln);
  ctx.applyCommon(obj, s.props, cScope, s.ln);
  ctx.ir.objects.push(obj);
}

export function parsePlane3(p: ParserCtx, ln: number): Stmt {
  p.eat('IDENT', 'plane3');
  const id = p.parseId();
  const props = p.parsePropsBlock();
  p.endStmt();
  return { k: 'plane3', id, props, ln };
}
