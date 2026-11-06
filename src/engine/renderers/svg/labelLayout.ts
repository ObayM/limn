import { px } from './coords';

export type Box = { x: number; y: number; w: number; h: number };
export type Pt = [number, number];

const LEADING = 0.4;
const MAX_LEAD = 4;
const SIDE = 4;
const GAP = 2;
const STEP = 4;
const REACH = 32;
// arabic letters ink past their advance width, so flush to the frame they get clipped
const EDGE = 3;
const BESIDE = 6;

const inside = (at: number, size: number, max: number) =>
  size >= max - 2 * EDGE ? -at : Math.max(0, EDGE - at) + Math.min(0, max - EDGE - at - size);

const overlap = (a: Box, b: Box) =>
  Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x) > SIDE &&
  Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y) >
    Math.min(MAX_LEAD, LEADING * Math.min(a.h, b.h));

const D = Math.SQRT1_2;
const AROUND: Pt[] = [
  [0, -1],
  [1, 0],
  [0, 1],
  [-1, 0],
  [D, -D],
  [-D, -D],
  [D, D],
  [-D, D],
];
const MOVES: Pt[] = Array.from({ length: REACH / STEP }, (_, i) => (i + 1) * STEP).flatMap((r) =>
  AROUND.map(([ux, uy]): Pt => [Math.round(ux * r) || 0, Math.round(uy * r) || 0])
);

function hits(b: Box, [x1, y1]: Pt, [x2, y2]: Pt) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  let lo = 0;
  let hi = 1;
  for (const [p, q] of [
    [-dx, x1 - b.x],
    [dx, b.x + b.w - x1],
    [-dy, y1 - b.y],
    [dy, b.y + b.h - y1],
  ]) {
    if (p === 0) {
      if (q < 0) return false;
    } else if (p < 0) lo = Math.max(lo, q / p);
    else hi = Math.min(hi, q / p);
    if (lo > hi) return false;
  }
  return true;
}

export function dodgeCurves(
  boxes: Box[],
  curves: Pt[][],
  W: number,
  H: number,
  kept: (Pt | undefined)[] = [],
  along: (Pt[] | undefined)[] = []
): Pt[] {
  const segments = curves.flatMap((line) => line.slice(1).map((b, i): [Pt, Pt] => [line[i], b]));
  const placed = boxes.map((b) => ({ ...b }));
  return boxes.map((box, i): Pt => {
    if (!box.w) return [0, 0];
    const own = along[i];
    const reach = REACH + GAP;
    const near = own
      ? segments
      : segments.filter(
          ([a, b]) =>
            Math.max(a[0], b[0]) >= box.x - reach &&
            Math.min(a[0], b[0]) <= box.x + box.w + reach &&
            Math.max(a[1], b[1]) >= box.y - reach &&
            Math.min(a[1], b[1]) <= box.y + box.h + reach
        );
    const crosses = (b: Box) => {
      const padded = { x: b.x - GAP, y: b.y - GAP, w: b.w + 2 * GAP, h: b.h + 2 * GAP };
      return near.some(([p, q]) => hits(padded, p, q));
    };
    if (!crosses(box)) return [0, 0];
    const clear = ([dx, dy]: Pt) => {
      const at = { ...box, x: box.x + dx, y: box.y + dy };
      return (
        at.x >= EDGE &&
        at.y >= EDGE &&
        at.x + at.w <= W - EDGE &&
        at.y + at.h <= H - EDGE &&
        !crosses(at) &&
        !placed.some((other, j) => j !== i && overlap(at, other))
      );
    };
    const was = kept[i];
    const held = was && (was[0] || was[1]) && (own || Math.hypot(...was) <= REACH) && clear(was);
    const free = held ? was : ((own && slide(box, own, clear)) ?? MOVES.find(clear));
    if (!free) return [0, 0];
    placed[i] = { ...box, x: box.x + free[0], y: box.y + free[1] };
    return free;
  });
}

// a curve's own label backs off along its curve from the end until it sits beside it in the clear
function slide(box: Box, line: Pt[], clear: (d: Pt) => boolean): Pt | undefined {
  const sides: Pt[] = [
    [BESIDE, -box.h - BESIDE],
    [BESIDE, BESIDE],
    [-box.w - BESIDE, -box.h - BESIDE],
    [-box.w - BESIDE, BESIDE],
  ];
  for (let n = line.length - 1; n >= 0; n -= 2)
    for (const [ox, oy] of sides) {
      const d: Pt = [line[n][0] + ox - box.x, line[n][1] + oy - box.y];
      if (clear(d)) return d;
    }
}

export function polylines(d: string): Pt[][] {
  const out: Pt[][] = [];
  for (const [, cmd, x, y] of d.matchAll(/([ML])\s*(-?[\d.]+)[\s,]+(-?[\d.]+)/g)) {
    if (cmd === 'M' || !out.length) out.push([]);
    out[out.length - 1].push([Number(x), Number(y)]);
  }
  return out;
}

export function placeLabels(
  boxes: Box[],
  W: number,
  H: number,
  curves: Pt[][] = [],
  kept: (Pt | undefined)[] = [],
  along: (Pt[] | undefined)[] = []
): [number, number][] {
  const placed: Box[] = [];
  const moves = boxes.map((box): Pt => {
    const x = box.x + inside(box.x, box.w, W);
    const y = box.y + inside(box.y, box.h, H);
    const clear = (dir: 1 | -1) => {
      let at = y;
      for (let n = 0; n <= placed.length; n++) {
        const hit = placed.find((other) => overlap({ ...box, x, y: at }, other));
        if (!hit) break;
        at = dir > 0 ? hit.y + hit.h : hit.y - box.h;
      }
      return at;
    };
    const down = clear(1);
    const up = clear(-1);
    const fits = (at: number) => at >= EDGE && at + box.h <= H - EDGE;
    const nearer = down - y <= y - up ? down : up;
    const to = fits(nearer) ? nearer : fits(down) ? down : fits(up) ? up : nearer;
    placed.push({ ...box, x, y: to });
    return [x - box.x, to - box.y];
  });
  if (!curves.length) return moves;
  const was = kept.map((k, i): Pt | undefined => k && [k[0] - moves[i][0], k[1] - moves[i][1]]);
  const dodged = dodgeCurves(placed, curves, W, H, was, along);
  return moves.map(([x, y], i) => [x + dodged[i][0], y + dodged[i][1]]);
}

const shifts = new WeakMap<Element, [number, number]>();
const squeezes = new WeakMap<Element, number>();

const ORIGIN = { left: 'left center', center: 'center', right: 'right center' } as const;

function squeeze(el: Element, k: number, W: number) {
  const box = el.querySelector<HTMLElement>('[data-label-box]');
  if (!box || el.tagName !== 'foreignObject') return;
  const was = squeezes.get(el) ?? 1;
  const natural = (box.getBoundingClientRect().width * k) / was;
  const room = W - 2 * EDGE;
  const now = natural > room ? room / natural : 1;
  if (now === was) return;
  squeezes.set(el, now);
  const align = getComputedStyle(box.parentElement ?? box).textAlign;
  box.style.transformOrigin =
    ORIGIN[align === 'right' || align === 'end' ? 'right' : align === 'center' ? 'center' : 'left'];
  box.style.transform = now === 1 ? '' : `scale(${now})`;
}

export function layoutLabels(svg: SVGSVGElement, W: number, H: number) {
  const frame = svg.getBoundingClientRect();
  if (!frame.width) return;
  const k = W / frame.width;
  const live = (el: Element) => !el.closest('[data-ghost]');
  const labels = [...svg.querySelectorAll<SVGGraphicsElement>('[data-label]')].filter(live);
  labels.forEach((el) => squeeze(el, k, W));
  const curves = [...svg.querySelectorAll('[data-curve]')]
    .filter(live)
    .flatMap((el) => polylines(el.getAttribute('d') ?? ''));
  const boxes = labels.map((el) => {
    const [dx, dy] = shifts.get(el) ?? [0, 0];
    const r = (el.querySelector('[data-label-box]') ?? el).getBoundingClientRect();
    return {
      x: (r.left - frame.left) * k - dx,
      y: (r.top - frame.top) * k - dy,
      w: r.width * k,
      h: r.height * k,
    };
  });
  const kept = labels.map((el) => shifts.get(el));
  const along = labels.map((el) => {
    const own = el.closest('[data-obj]')?.querySelector('[data-curve]');
    return own && !own.closest('[data-ghost]')
      ? polylines(own.getAttribute('d') ?? '').flat()
      : undefined;
  });
  placeLabels(boxes, W, H, curves, kept, along).forEach(([x, y], i) => {
    const el = labels[i];
    const next: [number, number] = boxes[i].w ? [px(x), px(y)] : [0, 0];
    const [dx, dy] = shifts.get(el) ?? [0, 0];
    if (next[0] === dx && next[1] === dy) return;
    shifts.set(el, next);
    if (next[0] || next[1]) el.setAttribute('transform', `translate(${next[0]} ${next[1]})`);
    else el.removeAttribute('transform');
  });
}
