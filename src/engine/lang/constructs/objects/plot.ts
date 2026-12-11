import type { Expr, PropMap, Stmt } from '../../ast';
import { BUILTINS } from '@/engine/expr';
import { CompileError } from '../../errors';
import { cNum, evalId, freeIds, known, niceNum } from '../../emit/helpers';
import type { CompileScope } from '../../emit/helpers';
import type { EmitCtx } from '../../emit/ctx';
import type { ParserCtx } from '../../parse/ctx';
import { plotBody } from '../../emit/fns';
import { chartLabel, outside, own } from './chart';

export const MAX_PLOT_POINTS = 60;
const DOT = 4;
const LABEL_SIZE = 12;

const pairs = (nums: number[]) => {
  const out: string[] = [];
  for (let i = 0; i + 1 < nums.length && out.length < 3; i += 2)
    out.push(`(${niceNum(nums[i])}, ${niceNum(nums[i + 1])})`);
  return `[${out.join(', ')}${nums.length > 6 ? ', ...' : ''}]`;
};

function fromText(text: string): number[] {
  return text
    .split(/[\s,;]+/)
    .filter(Boolean)
    .map(Number)
    .filter(Number.isFinite);
}

function propPairs(props: PropMap): string | undefined {
  const [xs, ys] = [props.get('x'), props.get('y')];
  if (!xs || !ys || xs === true || ys === true || xs.k !== 'list' || ys.k !== 'list') return;
  const nums = xs.items.flatMap((x, i) => {
    const y = ys.items[i];
    return x.k === 'num' && y?.k === 'num' ? [x.v, y.v] : [];
  });
  return nums.length ? pairs(nums) : undefined;
}

export function parsePlot(p: ParserCtx, ln: number): Stmt {
  p.eat('IDENT', 'plot');
  const t = p.peek();
  if (t.type !== 'IDENT')
    throw new CompileError(
      'a plot needs an id first, like plot rate = [(10, 12), (20, 30)]',
      t.line,
      t.col
    );
  const id = p.parseId();
  if (!p.check('ASSIGN')) {
    const at = p.peek();
    const props = p.check('LC') ? p.parsePropsBlock() : new Map();
    const given = propPairs(props);
    throw new CompileError(
      given
        ? `plot ${t.raw} takes (x, y) pairs after =, not x: and y: lists: plot ${t.raw} = ${given}`
        : `plot ${t.raw} needs = and its points, like plot ${t.raw} = [(10, 12), (20, 30)]`,
      at.line,
      at.col
    );
  }
  p.pos++;
  const data = p.parseExpr();
  const props = p.parsePropsBlock();
  p.endStmt();
  return { k: 'plot', id, data, props, ln };
}

function points(s: Extract<Stmt, { k: 'plot' }>, id: string, cScope: CompileScope, ctx: EmitCtx) {
  const { data, ln } = s;
  const like = `plot ${id} = [(10, 12), (20, 30)]`;
  if (data.k === 'str') {
    const nums = fromText(data.v);
    throw new CompileError(
      `plot ${id} takes points, not text. Write them as (x, y) pairs: plot ${id} = ${nums.length >= 4 ? pairs(nums) : '[(10, 12), (20, 30)]'}`,
      ln
    );
  }
  if (data.k !== 'list') {
    if (freeIds(data).includes('x'))
      throw new CompileError(
        `plot takes measured points, like ${like}. A formula is a curve: curve ${id} = <formula in x>`,
        ln
      );
    throw new CompileError(`plot ${id} takes a list of (x, y) points in [ ], like ${like}`, ln);
  }
  const items = data.items;
  if (items.length && items.every((e) => e.k === 'num'))
    throw new CompileError(
      `each point of plot ${id} is an (x, y) pair in round brackets: plot ${id} = ${pairs(items.map((e) => (e as { v: number }).v))}`,
      ln
    );
  const out: [number, number][] = [];
  for (const item of items) {
    const parts = item.k === 'tuple' || item.k === 'list' ? item.items : [item];
    if (item.k === 'list' && parts.length === 2)
      throw new CompileError(
        `write each point of plot ${id} in round brackets, like (${shown(parts[0])}, ${shown(parts[1])}), not [${shown(parts[0])}, ${shown(parts[1])}]`,
        ln
      );
    if (item.k !== 'tuple' || parts.length !== 2)
      throw new CompileError(
        `each point of plot ${id} is (x, y), two numbers; got ${item.k === 'tuple' ? `${parts.length} numbers` : 'something else'}`,
        ln
      );
    const hint = (name: string) =>
      `plot ${id} holds measured data, numbers fixed when the lesson compiles, and "${name}" changes as the scene runs. To move a point, use a point with drag:`;
    const live = parts.flatMap(freeIds).find((name) => name in ctx.ir.state);
    if (live) throw new CompileError(hint(live), ln);
    out.push([cNum(parts[0], cScope, ln, hint), cNum(parts[1], cScope, ln, hint)]);
  }
  if (out.length < 2) throw new CompileError(`plot ${id} needs at least two points`, ln);
  if (out.length > MAX_PLOT_POINTS)
    throw new CompileError(
      `a plot takes at most ${MAX_PLOT_POINTS} points and ${id} has ${out.length}. Keep every few, or write a long trace as a curve formula`,
      ln
    );
  for (let i = 1; i < out.length; i++) {
    const [a, b] = [out[i - 1], out[i]];
    if (b[0] === a[0])
      throw new CompileError(
        `plot ${id} has two points at x = ${niceNum(a[0])}. A plot is one value for each x, so keep one`,
        ln
      );
    if (b[0] < a[0])
      throw new CompileError(
        `plot ${id}: x has to go up, and (${niceNum(b[0])}, ${niceNum(b[1])}) comes after (${niceNum(a[0])}, ${niceNum(a[1])}). Sort the points by x`,
        ln
      );
  }
  return out;
}

const shown = (e: Expr) => (e.k === 'num' ? niceNum(e.v) : e.k === 'id' ? e.name : '...');

export function emitPlot(s: Extract<Stmt, { k: 'plot' }>, cScope: CompileScope, ctx: EmitCtx) {
  known('plot', s.props, s.ln);
  ctx.fits('plot', s.props, s.ln);
  const id = evalId(s.id, cScope, s.ln);
  if (id in BUILTINS || id === 'x')
    throw new CompileError(
      `"${id}" is a built-in name, so ${id}(...) would not read this plot. Name the plot after what it measures`,
      s.ln
    );
  const pts = points(s, id, cScope, ctx);
  const { space } = ctx.ir;
  for (const axis of [0, 1] as const) {
    if (ctx.zoom[axis ? 'y' : 'x']) continue;
    const values = pts.map((p) => p[axis]);
    const miss = outside(values, axis ? space.yDomain : space.xDomain, axis ? 'y' : 'x');
    if (miss) throw new CompileError(`plot ${id} ${miss}`, s.ln);
  }
  own(ctx, id, s.ln);
  ctx.ir.space.chart = true;

  const common: any = {};
  ctx.applyCommon(common, s.props, cScope, s.ln);
  const role = common.color ? common.role : 'primary';
  const base = {
    group: [id],
    color: common.color ?? 'primary',
    ...(role && { role }),
    ...(common.alpha !== undefined && { alpha: common.alpha }),
    ...(common.visibleIf && { visibleIf: common.visibleIf }),
    ...(common.context && { context: true }),
  };
  const objects: any[] = [];
  pts.slice(1).forEach(([x2, y2], i) => {
    const [x1, y1] = pts[i];
    objects.push({
      ...base,
      id: `${id}_line${i + 1}`,
      type: 'line',
      x1,
      y1,
      x2,
      y2,
      ...(common.style && { style: common.style }),
      ...(common.strokeWidth !== undefined && { strokeWidth: common.strokeWidth }),
    });
  });
  if (s.props.has('dots'))
    pts.forEach(([x, y], i) =>
      objects.push({ ...base, id: `${id}_dot${i + 1}`, type: 'point', x, y, r: DOT })
    );
  const label = s.props.get('label');
  if (label !== undefined) {
    if (label === true || label.k !== 'str' || !label.v.trim())
      throw new CompileError(`plot ${id} label: takes a few words in quotes`, s.ln);
    const [x, y] = pts[pts.length - 1];
    const [y0, y1] = space.yDomain as [number, number];
    const at = (rise: number) => ({ x, y: y + rise * (y1 - y0), anchor: 'end' as const });
    objects.push(
      chartLabel(
        {
          ...base,
          id: `${id}_label`,
          type: 'label',
          fontSize: LABEL_SIZE,
          text: ctx.shownText(label, cScope, s.ln),
        },
        [at(0.05), at(-0.1), at(0.12), at(-0.17)]
      )
    );
  }
  ctx.ir.objects.push(...objects);
  ctx.fns.set(id, { body: plotBody(pts), kind: 'plot' });
}
