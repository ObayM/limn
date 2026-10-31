import type { Stmt } from '../../ast';
import { CompileError } from '../../errors';
import { evalId, known, propNum } from '../../emit/helpers';
import type { CompileScope } from '../../emit/helpers';
import type { EmitCtx } from '../../emit/ctx';
import type { ParserCtx } from '../../parse/ctx';

export function emitCircle(
  s: Extract<Stmt, { k: 'circle' }>,
  cScope: CompileScope,
  ctx: EmitCtx
): void {
  known('circle', s.props, s.ln);
  ctx.fits('circle', s.props, s.ln);
  const id = evalId(s.id, cScope, s.ln);
  const [x, y] = ctx.lowerPairR(s.center, cScope, s.ln);
  const r = ctx.propLowerR(s.props, 'r', cScope, s.ln);
  if (r == null) throw new CompileError('circle needs an r: prop', s.ln);
  const obj: any = { id, type: 'circle', x, y, r };
  const opacity = propNum(s.props, 'opacity', s.ln, cScope);
  if (opacity != null) obj.opacity = opacity;
  ctx.applyCommon(obj, s.props, cScope, s.ln);
  ctx.ir.objects.push(obj);
}

export function parseCircle(p: ParserCtx, ln: number): Stmt {
  p.eat('IDENT', 'circle');
  const id = p.parseId();
  p.eat('ASSIGN');
  const center = p.parseExpr();
  const props = p.parsePropsBlock();
  p.endStmt();
  return { k: 'circle', id, center, props, ln };
}
