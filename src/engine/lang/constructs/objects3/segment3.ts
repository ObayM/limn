import type { Stmt } from '../../ast';
import { evalId, known, propStr } from '../../emit/helpers';
import type { CompileScope } from '../../emit/helpers';
import type { EmitCtx } from '../../emit/ctx';
import { CompileError } from '../../errors';
import type { ParserCtx } from '../../parse/ctx';

export function emitSegment3(
  s: Extract<Stmt, { k: 'segment3' }>,
  cScope: CompileScope,
  ctx: EmitCtx
): void {
  known('segment3', s.props, s.ln);
  ctx.fits('segment3', s.props, s.ln);
  const id = evalId(s.id, cScope, s.ln);
  const [x1, y1, z1] = ctx.lowerTripleR(s.from, cScope, s.ln);
  const [x2, y2, z2] = ctx.lowerTripleR(s.to, cScope, s.ln);
  const obj: any = { id, type: 'segment3', x1, y1, z1, x2, y2, z2 };
  if (s.props.has('arrow')) obj.arrow = true;
  const label = propStr(s.props, 'label', cScope);
  if (label) obj.label = ctx.liveText(label, cScope, s.ln);
  ctx.applyCommon(obj, s.props, cScope, s.ln);
  ctx.ir.objects.push(obj);
}

export function parseSegment3(p: ParserCtx, ln: number): Stmt {
  p.eat('IDENT', 'segment3');
  const id = p.parseId();
  p.eat('ASSIGN');
  const e = p.parseExpr();
  if (e.k !== 'arrow') throw new CompileError('segment3 must be (x1,y1,z1) -> (x2,y2,z2)', ln);
  const props = p.parsePropsBlock();
  p.endStmt();
  return { k: 'segment3', id, from: e.from, to: e.to, props, ln };
}
