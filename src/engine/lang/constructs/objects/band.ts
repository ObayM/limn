import type { Stmt } from '../../ast';
import { CompileError } from '../../errors';
import { cNum, evalId, known, niceNum } from '../../emit/helpers';
import type { CompileScope } from '../../emit/helpers';
import type { EmitCtx } from '../../emit/ctx';
import type { ParserCtx } from '../../parse/ctx';
import { MUTED } from '../diagram/text';
import { chartLabel, own, window } from './chart';
import type { Spot } from './chart';

const FILL = 0.1;
const LABEL_SIZE = 12;

export function parseBand(p: ParserCtx, ln: number): Stmt {
  p.eat('IDENT', 'band');
  const t = p.peek();
  if (t.type !== 'IDENT')
    throw new CompileError(
      'a band needs an id first, like band normal { y: [120, 160], label: "normal" }',
      t.line,
      t.col
    );
  const id = p.parseId();
  if (p.check('ASSIGN')) {
    p.pos++;
    const v = p.parseExpr();
    const range =
      v.k === 'list' && v.items.length === 2 && v.items.every((e) => e.k === 'num')
        ? `[${v.items.map((e) => niceNum((e as { v: number }).v)).join(', ')}]`
        : '[from, to]';
    throw new CompileError(
      `a band takes its range in braces, with no =: band ${t.raw} { y: ${range} } for a range of values, or { x: ${range} } for a stretch of x`,
      t.line,
      t.col
    );
  }
  const props = p.parsePropsBlock();
  p.endStmt();
  return { k: 'band', id, props, ln };
}

export function emitBand(s: Extract<Stmt, { k: 'band' }>, cScope: CompileScope, ctx: EmitCtx) {
  known('band', s.props, s.ln);
  ctx.fits('band', s.props, s.ln);
  const id = evalId(s.id, cScope, s.ln);
  const [xr, yr] = [s.props.get('x'), s.props.get('y')];
  if (!xr && !yr)
    throw new CompileError(
      `band ${id} needs y: [from, to] for a range of values (a normal range), or x: [from, to] for a stretch of x (a phase)`,
      s.ln
    );
  if (xr && yr)
    throw new CompileError(
      `band ${id} takes x: or y:, not both. It runs across the whole scene; for a box, use a rect`,
      s.ln
    );
  const axis = xr ? 'x' : 'y';
  const range = (xr ?? yr)!;
  if (range === true || range.k !== 'list' || range.items.length !== 2)
    throw new CompileError(`band ${id} ${axis}: takes [from, to], two numbers`, s.ln);
  const [a, b] = range.items.map((e) =>
    cNum(e, cScope, s.ln, (name) => `band ${id} needs fixed numbers, and "${name}" changes as the scene runs`)
  );
  if (b < a)
    throw new CompileError(`band ${id} runs backwards; write ${axis}: [${niceNum(b)}, ${niceNum(a)}]`, s.ln);
  if (b === a)
    throw new CompileError(
      `band ${id} ${axis}: [${niceNum(a)}, ${niceNum(b)}] is empty. A band is a range; one value is a line`,
      s.ln
    );
  if (ctx.zoom.x || ctx.zoom.y)
    throw new CompileError(`band ${id} needs a scene with fixed x: and y:, and this one zooms`, s.ln);
  const { xDomain, yDomain } = ctx.ir.space as {
    xDomain: [number, number];
    yDomain: [number, number];
  };
  const onAxis = axis === 'x' ? xDomain : yDomain;
  if (b <= onAxis[0] || a >= onAxis[1])
    throw new CompileError(
      `band ${id} ${axis}: [${niceNum(a)}, ${niceNum(b)}] lies outside the scene's ${axis}: [${niceNum(onAxis[0])}, ${niceNum(onAxis[1])}]. Try ${axis}: ${window(Math.min(a, onAxis[0]), Math.max(b, onAxis[1]))}`,
      s.ln
    );
  own(ctx, id, s.ln);
  ctx.ir.space.chart = true;
  const [lo, hi] = [Math.max(a, onAxis[0]), Math.min(b, onAxis[1])];

  const common: any = {};
  ctx.applyCommon(common, s.props, cScope, s.ln);
  const base = {
    group: [id],
    ...(common.alpha !== undefined && { alpha: common.alpha }),
    ...(common.visibleIf && { visibleIf: common.visibleIf }),
  };
  const [x0, x1] = xDomain;
  const [y0, y1] = yDomain;
  const rect =
    axis === 'y'
      ? { x: x0, y: lo, w: x1 - x0, h: hi - lo }
      : { x: lo, y: y0, w: hi - lo, h: y1 - y0 };
  ctx.ir.objects.push({
    ...base,
    id: `${id}_fill`,
    type: 'rect',
    ...rect,
    opacity: FILL,
    strokeWidth: 0,
    color: common.color ?? 'neutral',
    ...(common.role && { role: common.role }),
  });
  const label = s.props.get('label');
  if (label === undefined) return;
  if (label === true || label.k !== 'str' || !label.v.trim())
    throw new CompileError(`band ${id} label: takes a few words in quotes`, s.ln);
  const text = label.v.trim();
  const [left, right] = [x0 + 0.012 * (x1 - x0), x1 - 0.012 * (x1 - x0)];
  const [top, bottom] = [hi - 0.07 * (y1 - y0), lo + 0.03 * (y1 - y0)];
  const spots: Spot[] =
    axis === 'y'
      ? [
          { x: right, y: top, anchor: 'end' },
          { x: left, y: top, anchor: 'start' },
          { x: right, y: bottom, anchor: 'end' },
          { x: left, y: bottom, anchor: 'start' },
        ]
      : [
          { x: (lo + hi) / 2, y: y1 - 0.07 * (y1 - y0), anchor: 'middle' },
          { x: (lo + hi) / 2, y: y0 + 0.12 * (y1 - y0), anchor: 'middle' },
        ];
  ctx.ir.objects.push(
    chartLabel(
      { ...base, id: `${id}_label`, type: 'label', text, fontSize: LABEL_SIZE, color: MUTED },
      spots
    )
  );
}
