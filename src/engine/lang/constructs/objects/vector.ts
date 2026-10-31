import type { Stmt } from '../../ast';
import { evalId, known } from '../../emit/helpers';
import type { CompileScope } from '../../emit/helpers';
import type { EmitCtx } from '../../emit/ctx';
import { CompileError } from '../../errors';
import type { ParserCtx } from '../../parse/ctx';

export function emitVector(
  s: Extract<Stmt, { k: 'vector' }>,
  cScope: CompileScope,
  ctx: EmitCtx
): void {
  known('vector', s.props, s.ln);
  ctx.fits('vector', s.props, s.ln);
  const id = evalId(s.id, cScope, s.ln);
  const [x1, y1] = ctx.lowerPairR(s.from, cScope, s.ln);
  const [x2, y2] = ctx.lowerPairR(s.to, cScope, s.ln);
  const obj: any = { id, type: 'vector', x1, y1, x2, y2 };
  ctx.applyCommon(obj, s.props, cScope, s.ln);
  ctx.ir.objects.push(obj);
}

export function parseVector(p: ParserCtx, ln: number): Stmt {
  p.eat('IDENT', 'vector');
  const id = p.parseId();
  p.eat('ASSIGN');
  const e = p.parseExpr();
  if (e.k !== 'arrow') throw new CompileError('vector must be (x1,y1) -> (x2,y2)', ln);
  const props = p.parsePropsBlock();
  p.endStmt();
  return { k: 'vector', id, from: e.from, to: e.to, props, ln };
}
