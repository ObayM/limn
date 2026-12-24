import { evalBool, evalNumber, interpolate } from '@/engine/runtime/eval';
import { expandObjects } from '@/engine/runtime/expand';
import { withDefs } from '@/engine/runtime/defs';
import { foldTo } from '@/engine/runtime/steps';
import type { SceneIR, Scope } from '@/engine/ir/types';
import type { CoordSystem } from '@/engine/renderers/svg/types';
import { textWidth } from '@/engine/renderers/svg/textFit';
import { NOTE_SIZE, along, frame, segment } from '@/engine/renderers/svg/primitives/note';
import type { Anchor } from './Name';
import { radiusOf } from './Dot';
import { flatFrame, flatHeight } from './frame';
import { outlineOf, type Pt } from './geometry';
import { labelSize } from './labels';

const PAD = 10;
const PASSES = 3;
const NOTE_REACH = 14;

type Span = [number, number];
type Domains = { x: Span; y: Span };

const around = ([x, y]: Pt, rx: number, ry = rx): Pt[] => [
  [x - rx, y - ry],
  [x + rx, y + ry],
];

const bare = (tex: string) => tex.replace(/\\[a-zA-Z]+/g, 'x').replace(/[{}$\\^_]/g, '');

function wording(
  text: string | undefined,
  [x, y]: Pt,
  size: number,
  scope: Scope,
  anchor: Anchor = 'start'
): Pt[] {
  if (!text) return [];
  const width = textWidth(bare(interpolate(text, scope)), size);
  const left = anchor === 'start' ? x : anchor === 'end' ? x - width : x - width / 2;
  return [
    [left, y - size],
    [left + width, y + size * 0.3],
  ];
}

function noted(obj: any, scope: Scope, cx: CoordSystem): Pt[] | null {
  const ends = segment(obj, scope, cx);
  if (!ends) return null;
  const offset = obj.offset ?? NOTE_REACH;
  const f = frame(...ends, obj.type === 'dimension' ? offset < 0 : obj.flip);
  if (!f) return ends;
  const reach = Math.abs(offset);
  const middle: Pt = [(ends[0][0] + ends[1][0]) / 2, (ends[0][1] + ends[1][1]) / 2];
  const [x, y] = along(middle, f.n, reach + 8);
  const anchor = f.n[0] > 0.35 ? 'start' : f.n[0] < -0.35 ? 'end' : 'middle';
  return [
    ...ends,
    ...ends.map((p) => along(p, f.n, reach)),
    ...wording(obj.label, [x, y + 0.35 * NOTE_SIZE], NOTE_SIZE, scope, anchor),
  ];
}

function reachOf(obj: any, scope: Scope, cx: CoordSystem): Pt[] | null {
  const n = (key: string) => evalNumber(obj[key], scope);
  const at = (x = 'x', y = 'y'): Pt => [cx.toX(n(x)), cx.toY(n(y))];
  const across = (units: number) => Math.abs(cx.toX(units) - cx.toX(0));
  switch (obj.type) {
    case 'rect':
    case 'circle':
    case 'polygon': {
      const o = outlineOf(obj, scope, cx);
      if (!o) return [];
      if (o.kind === 'ring') return around([o.x, o.y], o.rx, o.ry);
      return o.kind === 'path'
        ? o.points
        : [
            [o.x, o.y],
            [o.x + o.w, o.y + o.h],
          ];
    }
    case 'label':
      return wording(obj.text, at(), labelSize(obj, cx), scope, obj.anchor);
    case 'point': {
      const r = radiusOf(obj, 7);
      const [x, y] = at();
      const [dx, dy] = obj.labelOffset ?? [0, 0];
      const name: Pt = [x + r + 6 + dx, y - r - 4 + dy];
      return [...around([x, y], r), ...wording(obj.label, name, 16, scope)];
    }
    case 'line':
    case 'vector':
    case 'slope':
    case 'highlight':
      return obj.through ? null : segment(obj, scope, cx);
    case 'brace':
    case 'dimension':
      return noted(obj, scope, cx);
    case 'arc':
      return around(at(), across(n('r')));
    case 'angle':
      return around(at(), obj.r ?? 24);
    case 'atom':
      return around(at(), across(n('unit')) / 2);
    case 'image':
      return [at(), [cx.toX(n('x') + n('w')), cx.toY(n('y') + n('h'))]];
    case 'callout': {
      const [p, t] = [at(), at('tx', 'ty')];
      const anchor = Math.abs(t[0] - p[0]) <= 8 ? 'middle' : t[0] < p[0] ? 'start' : 'end';
      const size = obj.fontSize ?? NOTE_SIZE;
      return [t, ...wording(obj.text, [p[0], p[1] + 0.35 * size], size, scope, anchor)];
    }
    default:
      return null;
  }
}

function looksOf(ir: SceneIR, live: Scope): Scope[] {
  const steps = (ir.timeline ?? []).map((_, i) => ({ ...live, ...foldTo(ir, i) }));
  const edges = Object.entries(ir.state).flatMap(([key, v]) =>
    v.type === 'number' && v.min != null && v.max != null
      ? [v.min, v.max].map((edge) => ({ ...live, [key]: edge }))
      : []
  );
  return [live, ...steps, ...edges].map((look) => withDefs(ir.defs, look));
}

export function fitContent(ir: SceneIR, W: number): Domains | null {
  const { type, axes, grid, chart, xTicks, xView, yView, xDomain, yDomain } = ir.space;
  if (type !== 'plane' || axes !== false || grid || chart || xTicks || xView || yView || !yDomain)
    return null;
  if (ir.objects.some((o) => 'draggable' in o && o.draggable)) return null;
  const live = Object.fromEntries(Object.entries(ir.state).map(([key, v]) => [key, v.init]));
  const looks = looksOf(ir, live).map((scope) => ({
    scope,
    objects: expandObjects(ir.objects, scope).filter(
      (o) => o.visibleIf === undefined || evalBool(o.visibleIf, scope)
    ),
  }));
  let found: Domains = { x: xDomain, y: yDomain };
  for (let pass = 0; pass < PASSES; pass++) {
    const space = { ...ir.space, xDomain: found.x, yDomain: found.y };
    const { cx } = flatFrame(space, found.x, found.y, W, flatHeight(space, W));
    const reached = looks.flatMap(({ scope, objects }) =>
      objects.map((o) => reachOf(o, scope, cx))
    );
    if (reached.includes(null)) return null;
    const seen = reached.flatMap((points) => points ?? []).filter((p) => p.every(Number.isFinite));
    if (!seen.length) return null;
    const [xs, ys] = [seen.map((p) => p[0]), seen.map((p) => p[1])];
    const within = ([lo, hi]: Span, from: number, to: number): Span => [
      Math.max(lo, from),
      Math.min(hi, to),
    ];
    const x = within(xDomain, cx.fromX(Math.min(...xs) - PAD), cx.fromX(Math.max(...xs) + PAD));
    const y = within(yDomain, cx.fromY(Math.max(...ys) + PAD), cx.fromY(Math.min(...ys) - PAD));
    if (x[1] <= x[0] || y[1] <= y[0]) return found;
    found = { x, y };
  }
  return found;
}
