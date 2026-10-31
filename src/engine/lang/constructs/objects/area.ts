import type { Stmt } from '../../ast';
import { lower, evalId, known, propNum } from '../../emit/helpers';
import type { CompileScope } from '../../emit/helpers';
import type { EmitCtx } from '../../emit/ctx';
import type { ParserCtx } from '../../parse/ctx';

export function emitArea(
  s: Extract<Stmt, { k: 'area' }>,
  cScope: CompileScope,
  ctx: EmitCtx
): void {
  known('area', s.props, s.ln);
  ctx.fits('area', s.props, s.ln);
  const id = evalId(s.id, cScope, s.ln);
  const obj: any = { id, type: 'area', expr: ctx.lowerR(s.expr, cScope, s.ln, ['x']) };
  const lowerB = s.props.get('lower');
  if (lowerB && lowerB !== true) obj.lower = ctx.lowerR(lowerB, cScope, s.ln, ['x']);
  const from = ctx.propLowerR(s.props, 'from', cScope, s.ln);
  const to = ctx.propLowerR(s.props, 'to', cScope, s.ln);
  if (from != null) obj.from = from;
  if (to != null) obj.to = to;
  const opacity = propNum(s.props, 'opacity', s.ln, cScope);
  if (opacity != null) obj.opacity = opacity;
  ctx.applyCommon(obj, s.props, cScope, s.ln);
  ctx.ir.objects.push(obj);
}

// same shape as curve: area <id> = <upper expr> { from, to, lower, opacity, ... }
export function parseArea(p: ParserCtx, ln: number): Stmt {
  p.eat('IDENT', 'area');
  const id = p.parseId();
  p.eat('ASSIGN');
  const expr = p.parseExpr();
  const props = p.parsePropsBlock();
  p.endStmt();
  return { k: 'area', id, expr, props, ln };
}
