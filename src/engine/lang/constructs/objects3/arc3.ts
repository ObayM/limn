import type { Stmt } from '../../ast';
import { CompileError } from '../../errors';
import { evalId, known, propStr } from '../../emit/helpers';
import type { CompileScope } from '../../emit/helpers';
import type { EmitCtx } from '../../emit/ctx';
import type { ParserCtx } from '../../parse/ctx';

export function emitArc3(
  s: Extract<Stmt, { k: 'arc3' }>,
  cScope: CompileScope,
  ctx: EmitCtx
): void {
  if (s.pts.length !== 3)
    throw new CompileError(
      'arc3 needs three points: [(ax, ay, az), (vx, vy, vz), (bx, by, bz)], the corner in the middle',
      s.ln
    );
  const id = evalId(s.id, cScope, s.ln);
  const [[ax, ay, az], [x, y, z], [bx, by, bz]] = s.pts.map((pt) =>
    ctx.lowerTripleR(pt, cScope, s.ln)
  );
  known('arc3', s.props, s.ln);
  ctx.fits('arc3', s.props, s.ln);
  const all = [ax, ay, az, x, y, z, bx, by, bz];
  if (all.every((n): n is number => typeof n === 'number')) {
    const [da, db] = [all.slice(0, 3), all.slice(6)].map((p) => p.map((n, i) => n - all[3 + i]));
    const cross = [
      da[1] * db[2] - da[2] * db[1],
      da[2] * db[0] - da[0] * db[2],
      da[0] * db[1] - da[1] * db[0],
    ];
    if (!Math.hypot(...da) || !Math.hypot(...db))
      throw new CompileError('arc3 has an arm with no length: a point sits on the corner', s.ln);
    if (Math.hypot(...cross) < 1e-9 * Math.hypot(...da) * Math.hypot(...db))
      throw new CompileError(
        'arc3 arms lie along one line, so they span no plane to draw the arc in',
        s.ln
      );
  }
  const obj: any = { id, type: 'arc3', ax, ay, az, x, y, z, bx, by, bz };
  const r = ctx.propLowerR(s.props, 'r', cScope, s.ln);
  if (r != null) {
    if (typeof r === 'number' && !(r > 0))
      throw new CompileError('arc3 r: must be a positive radius in scene units', s.ln);
    obj.r = r;
  }
  const label = propStr(s.props, 'label', cScope);
  if (label) obj.label = ctx.liveText(label, cScope, s.ln);
  if (s.props.has('right')) obj.right = true;
  ctx.applyCommon(obj, s.props, cScope, s.ln);
  ctx.ir.objects.push(obj);
}

export function parseArc3(p: ParserCtx, ln: number): Stmt {
  p.eat('IDENT', 'arc3');
  const id = p.parseId();
  p.eat('ASSIGN');
  const list = p.parseExpr();
  const props = p.parsePropsBlock();
  p.endStmt();
  return { k: 'arc3', id, pts: list.k === 'list' ? list.items : [], props, ln };
}
