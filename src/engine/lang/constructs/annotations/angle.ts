import type { Stmt } from '../../ast';
import { CompileError } from '../../errors';
import { evalId, known, propNum, propStr } from '../../emit/helpers';
import type { CompileScope } from '../../emit/helpers';
import type { EmitCtx } from '../../emit/ctx';
import type { ParserCtx } from '../../parse/ctx';

export function emitAngle(
  s: Extract<Stmt, { k: 'angle' }>,
  cScope: CompileScope,
  ctx: EmitCtx
): void {
  ctx.fits('angle', s.props, s.ln);
  if (s.pts.length !== 3)
    throw new CompileError(
      'angle needs three points: [(ax, ay), (vx, vy), (bx, by)], the corner in the middle',
      s.ln
    );
  const id = evalId(s.id, cScope, s.ln);
  const [[ax, ay], [x, y], [bx, by]] = s.pts.map((pt) => ctx.lowerPairR(pt, cScope, s.ln));
  known('angle', s.props, s.ln);
  const obj: any = { id, type: 'angle', ax, ay, x, y, bx, by };
  const label = propStr(s.props, 'label', cScope);
  if (label) obj.label = ctx.liveText(label, cScope, s.ln);
  const r = propNum(s.props, 'r', s.ln, cScope);
  if (r != null) obj.r = r;
  if (s.props.has('right')) obj.right = true;
  ctx.applyCommon(obj, s.props, cScope, s.ln);
  ctx.ir.objects.push(obj);
}

export function parseAngle(p: ParserCtx, ln: number): Stmt {
  p.eat('IDENT', 'angle');
  const id = p.parseId();
  p.eat('ASSIGN');
  const list = p.parseExpr();
  const props = p.parsePropsBlock();
  p.endStmt();
  return { k: 'angle', id, pts: list.k === 'list' ? list.items : [], props, ln };
}
