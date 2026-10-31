import type { Stmt } from '../../ast';
import { CompileError } from '../../errors';
import { evalId, known, propNum } from '../../emit/helpers';
import type { CompileScope } from '../../emit/helpers';
import type { EmitCtx } from '../../emit/ctx';
import type { ParserCtx } from '../../parse/ctx';

export function emitRect(
  s: Extract<Stmt, { k: 'rect' }>,
  cScope: CompileScope,
  ctx: EmitCtx
): void {
  known('rect', s.props, s.ln);
  ctx.fits('rect', s.props, s.ln);
  const id = evalId(s.id, cScope, s.ln);
  const [x, y] = ctx.lowerPairR(s.pos, cScope, s.ln);
  const w = ctx.propLowerR(s.props, 'w', cScope, s.ln);
  const h = ctx.propLowerR(s.props, 'h', cScope, s.ln);
  if (w == null || h == null) throw new CompileError('rect needs w: and h: props', s.ln);
  const obj: any = { id, type: 'rect', x, y, w, h };
  const rotate = ctx.propLowerR(s.props, 'rotate', cScope, s.ln);
  if (rotate != null) obj.rotate = rotate;
  const opacity = propNum(s.props, 'opacity', s.ln, cScope);
  if (opacity != null) obj.opacity = opacity;
  ctx.applyCommon(obj, s.props, cScope, s.ln);
  ctx.ir.objects.push(obj);
}

export function parseRect(p: ParserCtx, ln: number): Stmt {
  p.eat('IDENT', 'rect');
  const id = p.parseId();
  p.eat('ASSIGN');
  const pos_ = p.parseExpr();
  const props = p.parsePropsBlock();
  p.endStmt();
  return { k: 'rect', id, pos: pos_, props, ln };
}
