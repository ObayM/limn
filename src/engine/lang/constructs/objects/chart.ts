import { CompileError } from '../../errors';
import { niceNum } from '../../emit/helpers';
import type { EmitCtx } from '../../emit/ctx';
import { evalExpr } from '@/engine/expr';
import type { Scope, Value } from '@/engine/expr';
import { leaves } from '../../emit/groups';

function niceStep(span: number): number {
  const raw = span / 8;
  const pow = 10 ** Math.floor(Math.log10(raw));
  const n = raw / pow;
  return (n > 5 ? 10 : n > 2 ? 5 : n > 1 ? 2 : 1) * pow;
}

export function span(lo: number, hi: number): [number, number] {
  const step = niceStep(hi - lo || Math.abs(hi) || 1);
  const a = Math.floor(lo / step) * step;
  const b = Math.ceil(hi / step) * step;
  return [a, b === a ? a + step : b];
}

export function window(lo: number, hi: number): string {
  const [a, b] = span(lo, hi);
  return `[${niceNum(a)}, ${niceNum(b)}]`;
}

export function outside(
  values: number[],
  domain: [number, number],
  axis: 'x' | 'y'
): string | undefined {
  const [lo, hi] = [Math.min(...values), Math.max(...values)];
  if (lo >= domain[0] && hi <= domain[1]) return;
  const from = lo === hi ? `sits at ${axis} = ${niceNum(lo)}` : `runs from ${axis} = ${niceNum(lo)} to ${niceNum(hi)}`;
  return `${from}, but the scene's ${axis}: [${niceNum(domain[0])}, ${niceNum(domain[1])}] cuts it off. Try ${axis}: ${window(Math.min(lo, domain[0]), Math.max(hi, domain[1]))}`;
}

export function own(ctx: EmitCtx, id: string, ln: number): void {
  if (ctx.groups.has(id) || ctx.fns.has(id))
    throw new CompileError(`"${id}" is already used by another object or group`, ln);
  ctx.groups.set(id, ln);
}

type Anchor = 'start' | 'middle' | 'end';
export type Spot = { x: number; y: number; anchor: Anchor };
type Box = { left: number; right: number; bottom: number; top: number };

const PLOT_W = 580;
const PLOT_H = 260;
const GLYPH = 0.6;
const spots = new WeakMap<object, Spot[]>();
const solids = new WeakSet<object>();

export function solid<T extends object>(o: T): T {
  solids.add(o);
  return o;
}

export function chartLabel(label: Record<string, unknown>, options: Spot[]) {
  spots.set(label, options);
  return Object.assign(label, options[0]);
}

const textLength = (text: unknown) =>
  typeof text === 'string'
    ? text.length
    : ((text as { parts: unknown[] }).parts ?? []).reduce<number>(
        (n, p) => n + (typeof p === 'string' ? p.length : 4),
        0
      );

// the renderers size the plot to the card, so pixels here are a typical card's
export function placeChartLabels(ctx: EmitCtx): void {
  const objects = leaves(ctx.ir.objects);
  const own = objects.filter((o) => spots.has(o));
  if (!own.length || ctx.zoom.x || ctx.zoom.y) return;
  const [x0, x1] = ctx.ir.space.xDomain as [number, number];
  const [y0, y1] = ctx.ir.space.yDomain as [number, number];
  const px = (x1 - x0) / PLOT_W;
  const py = (y1 - y0) / PLOT_H;
  const scope: Scope = Object.fromEntries(
    Object.entries(ctx.ir.state).map(([k, d]) => [k, (d as { init: Value }).init])
  );
  const reads: ((x: number) => number)[] = [...ctx.fns.values()].map((f) => (x) => {
    try {
      return evalExpr(f.body, { ...scope, x }) as number;
    } catch {
      return NaN;
    }
  });
  for (const o of objects)
    if (o.type === 'line' && [o.x1, o.y1, o.x2, o.y2].every((v) => typeof v === 'number') && o.x1 !== o.x2 && !o.group) {
      const [a, b] = o.x1 < o.x2 ? [[o.x1, o.y1], [o.x2, o.y2]] : [[o.x2, o.y2], [o.x1, o.y1]];
      reads.push((x) => (x < a[0] || x > b[0] ? NaN : a[1] + ((b[1] - a[1]) * (x - a[0])) / (b[0] - a[0])));
    }
  const boxOf = (o: Record<string, any>, at: Spot): Box => {
    const size = o.fontSize ?? 14;
    const w = textLength(o.text) * size * GLYPH * px;
    const left = at.anchor === 'end' ? at.x - w : at.anchor === 'middle' ? at.x - w / 2 : at.x;
    return { left, right: left + w, bottom: at.y - 0.3 * size * py, top: at.y + size * py };
  };
  const taken: Box[] = objects
    .filter((o) => o.type === 'label' && !spots.has(o) && typeof o.x === 'number' && typeof o.y === 'number')
    .map((o) => boxOf(o, { x: o.x, y: o.y, anchor: o.anchor ?? 'start' }));
  for (const o of objects)
    if (solids.has(o)) taken.push({ left: o.x, right: o.x + o.w, bottom: o.y, top: o.y + o.h });
  const ay = Math.min(y1, Math.max(y0, 0));
  const ax = Math.min(x1, Math.max(x0, 0));
  const { xAxis, yAxis } = ctx.ir.space;
  if (xAxis) taken.push({ left: x1 - (xAxis.name?.length ?? 0) * 8.6 * px, right: x1, bottom: ay, top: ay + 24 * py });
  if (yAxis) taken.push({ left: ax, right: ax + (12 + (yAxis.name?.length ?? 0) * 8.6) * px, bottom: y1 - 22 * py, top: y1 });
  const overlaps = (a: Box, b: Box) =>
    a.left < b.right && b.left < a.right && a.bottom < b.top && b.bottom < a.top;
  const crossed = (b: Box) =>
    reads.some((read) => {
      let side = 0;
      for (let i = 0; i <= 16; i++) {
        const y = read(b.left + ((b.right - b.left) * i) / 16);
        if (!Number.isFinite(y)) continue;
        const now = y < b.bottom - 4 * py ? -1 : y > b.top + 4 * py ? 1 : 0;
        if (now === 0 || (side && now !== side)) return true;
        side = now;
      }
      return false;
    });
  for (const o of own) {
    const options = spots.get(o)!;
    const fits = (at: Spot) => {
      const b = boxOf(o, at);
      return b.left >= x0 && b.right <= x1 && b.bottom >= y0 && b.top <= y1 && !crossed(b) && !taken.some((t) => overlaps(t, b));
    };
    const at = options.find(fits) ?? options[0];
    Object.assign(o, at);
    taken.push(boxOf(o, at));
  }
}
