import type { Stmt, Expr } from '../../ast';
import { CompileError } from '../../errors';
import { suggest, evalId, known, propStr } from '../../emit/helpers';
import type { CompileScope } from '../../emit/helpers';
import type { EmitCtx } from '../../emit/ctx';
import type { ParserCtx } from '../../parse/ctx';

export function emitLine(
  s: Extract<Stmt, { k: 'line' }>,
  cScope: CompileScope,
  ctx: EmitCtx
): void {
  if (s.props.has('label'))
    throw new CompileError(
      'a line takes no label:. Name it with a label beside it: label at (x, y) = "alert line"',
      s.ln
    );
  const through = s.props.get('through');
  if (through && through !== true && through.k === 'tuple')
    throw new CompileError(
      'through: takes the id of a point, not (x, y). For a straight line from one spot to another, write line l = (x1, y1) -> (x2, y2)',
      s.ln
    );
  known('line', s.props, s.ln);
  ctx.fits('line', s.props, s.ln);
  const id = evalId(s.id, cScope, s.ln);
  const obj: any = { id, type: 'line' };
  if (s.seg) {
    const [x1, y1] = ctx.lowerPairR(s.seg[0], cScope, s.ln);
    const [x2, y2] = ctx.lowerPairR(s.seg[1], cScope, s.ln);
    obj.x1 = x1;
    obj.y1 = y1;
    obj.x2 = x2;
    obj.y2 = y2;
  } else {
    if (ctx.ir.space?.type === 'numberline')
      throw new CompileError(
        'a line on a numberline runs between two x values, write it as (x1, 0) -> (x2, 0)',
        s.ln
      );
    const through = propStr(s.props, 'through', cScope);
    const slope = ctx.propLowerR(s.props, 'slope', cScope, s.ln);
    if (through) {
      if (!ctx.ir.objects.some((o: any) => o.id === through)) {
        throw new CompileError(
          `line goes through "${through}" but no such object exists yet${suggest(
            through,
            ctx.ir.objects.map((o: any) => o.id)
          )}`,
          s.ln
        );
      }
      obj.through = through;
    }
    if (slope != null) obj.slope = slope;
  }
  ctx.applyCommon(obj, s.props, cScope, s.ln);
  ctx.ir.objects.push(obj);
}

export function parseLine(p: ParserCtx, ln: number): Stmt {
  p.eat('IDENT', 'line');
  const id = p.parseId();
  let seg: [Expr, Expr] | null = null;
  if (p.check('ASSIGN')) {
    p.eat('ASSIGN');
    const e = p.parseExpr();
    if (e.k !== 'arrow') throw new CompileError('line segment must be (x1,y1) -> (x2,y2)', ln);
    seg = [e.from, e.to];
  }
  const props = p.parsePropsBlock();
  p.endStmt();
  return { k: 'line', id, seg, props, ln };
}
