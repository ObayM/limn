import { BAR_WIDTH, fieldAt, poles, type Bar, type Sources } from './solve';

export interface Frame {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

export type Pt = [number, number];

export interface FieldLine {
  pts: Pt[];
  closed: boolean;
}

export const MAX_LINE_STEPS = 700;
export const MAX_TOTAL_STEPS = 12000;

const MIN_FIELD = 1e-30;
const HIT = 0.022;
const BAR_REACH = 0.3;
const BAR_CANDIDATES = 3;

const size = (f: Frame) => Math.min(f.x1 - f.x0, f.y1 - f.y0);
const inside = (f: Frame, x: number, y: number) => x >= f.x0 && x <= f.x1 && y >= f.y0 && y <= f.y1;

function direction(s: Sources, x: number, y: number): Pt | null {
  const b = fieldAt(s, x, y, true);
  const m = Math.hypot(b[0], b[1]);
  return m > MIN_FIELD ? [b[0] / m, b[1] / m] : null;
}

function nearest(s: Sources, x: number, y: number): number {
  let d = Infinity;
  for (const w of s.wires) if (w.kind === 'perp') d = Math.min(d, Math.hypot(x - w.x, y - w.y));
  for (const b of s.bars) {
    const [nx, ny, sx, sy] = poles(b);
    d = Math.min(d, Math.hypot(x - nx, y - ny), Math.hypot(x - sx, y - sy));
  }
  return d;
}

export const barWidth = (b: Bar) => BAR_WIDTH * Math.hypot(b.x2 - b.x1, b.y2 - b.y1);

export function inBar(b: Bar, x: number, y: number): boolean {
  const dx = b.x2 - b.x1;
  const dy = b.y2 - b.y1;
  const len = Math.hypot(dx, dy);
  if (!(len > 0)) return false;
  const u = ((x - b.x1) * dx + (y - b.y1) * dy) / len;
  const v = (-(x - b.x1) * dy + (y - b.y1) * dx) / len;
  return u >= 0 && u <= len && Math.abs(v) <= barWidth(b) / 2;
}

function hitsSource(s: Sources, f: Frame, x: number, y: number): boolean {
  const reach = HIT * size(f);
  for (const w of s.wires)
    if (w.kind === 'perp' && Math.hypot(x - w.x, y - w.y) < reach) return true;
  return s.bars.some((b) => inBar(b, x, y));
}

function step(s: Sources, p: Pt, h: number, sign: 1 | -1): Pt | null {
  const k1 = direction(s, p[0], p[1]);
  if (!k1) return null;
  const at = (k: Pt, t: number): Pt | null =>
    direction(s, p[0] + sign * k[0] * t, p[1] + sign * k[1] * t);
  const k2 = at(k1, h / 2) ?? k1;
  const k3 = at(k2, h / 2) ?? k2;
  const k4 = at(k3, h) ?? k3;
  return [
    p[0] + (sign * h * (k1[0] + 2 * k2[0] + 2 * k3[0] + k4[0])) / 6,
    p[1] + (sign * h * (k1[1] + 2 * k2[1] + 2 * k3[1] + k4[1])) / 6,
  ];
}

function crossing(f: Frame, a: Pt, b: Pt): Pt {
  let t = 1;
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  if (dx > 0) t = Math.min(t, (f.x1 - a[0]) / dx);
  if (dx < 0) t = Math.min(t, (f.x0 - a[0]) / dx);
  if (dy > 0) t = Math.min(t, (f.y1 - a[1]) / dy);
  if (dy < 0) t = Math.min(t, (f.y0 - a[1]) / dy);
  t = Math.max(0, Math.min(1, t));
  return [a[0] + dx * t, a[1] + dy * t];
}

function near(a: Pt, b: Pt, p: Pt): number {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const len2 = dx * dx + dy * dy;
  const t =
    len2 > 0 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / len2)) : 0;
  return Math.hypot(a[0] + dx * t - p[0], a[1] + dy * t - p[1]);
}

function walk(
  s: Sources,
  f: Frame,
  start: Pt,
  sign: 1 | -1,
  budget: { left: number },
  skipHits: number
): FieldLine {
  const L = size(f);
  const pts: Pt[] = [start];
  let p = start;
  for (let i = 0; i < MAX_LINE_STEPS && budget.left > 0; i++) {
    budget.left--;
    const d = nearest(s, p[0], p[1]);
    const h = Math.min(L / 40, Math.max(L / 2000, d * 0.16));
    const next = step(s, p, h, sign);
    if (!next || !Number.isFinite(next[0]) || !Number.isFinite(next[1])) break;
    if (!inside(f, next[0], next[1])) {
      pts.push(crossing(f, p, next));
      break;
    }
    pts.push(next);
    if (i >= skipHits && hitsSource(s, f, next[0], next[1])) break;
    if (i >= 8 && near(p, next, start) < 0.5 * h) {
      pts[pts.length - 1] = start;
      return { pts, closed: true };
    }
    p = next;
  }
  return { pts, closed: false };
}

export function traceFrom(
  s: Sources,
  f: Frame,
  start: Pt,
  both: boolean,
  budget: { left: number } = { left: MAX_TOTAL_STEPS }
): FieldLine {
  const forward = walk(s, f, start, 1, budget, 3);
  if (forward.closed || !both) return forward;
  const back = walk(s, f, start, -1, budget, 3);
  return { pts: [...back.pts.reverse(), ...forward.pts.slice(1)], closed: false };
}

function rayToFrame(f: Frame, o: Pt, r: Pt): number {
  const tx = r[0] > 0 ? (f.x1 - o[0]) / r[0] : r[0] < 0 ? (f.x0 - o[0]) / r[0] : Infinity;
  const ty = r[1] > 0 ? (f.y1 - o[1]) / r[1] : r[1] < 0 ? (f.y0 - o[1]) / r[1] : Infinity;
  return Math.max(0, Math.min(tx, ty));
}

function wireSeeds(s: Sources, id: string, n: number, f: Frame): Pt[] {
  const w = s.wires.find((q) => q.id === id);
  if (!w || w.kind !== 'perp' || !inside(f, w.x, w.y)) return [];
  const L = size(f);
  const others: Sources = { ...s, wires: s.wires.filter((q) => q.id !== id) };
  const bg = fieldAt(others, w.x, w.y, true);
  const bm = Math.hypot(bg[0], bg[1]);
  const own = (s.mu * Math.abs(w.I)) / (2 * Math.PI * (L / 2) * s.scale);
  const sign = w.I >= 0 ? 1 : -1;
  const lone = !(bm > 1e-3 * own);
  const ray: Pt = lone ? [1, 0] : [(sign * bg[1]) / bm, (-sign * bg[0]) / bm];
  const edges = Math.min(w.x - f.x0, f.x1 - w.x, w.y - f.y0, f.y1 - w.y);
  const alone = lone && !s.bars.length && !s.wires.some((q) => q.id !== id && q.kind === 'perp');
  let rmax = alone ? 0.92 * edges : 0.94 * rayToFrame(f, [w.x, w.y], ray);
  for (const q of s.wires) {
    if (q.id === id || q.kind !== 'perp') continue;
    const d = Math.hypot(q.x - w.x, q.y - w.y);
    if (d > 0 && (ray[0] * (q.x - w.x) + ray[1] * (q.y - w.y)) / d > 0.6)
      rmax = Math.min(rmax, 0.47 * d);
  }
  const rmin = Math.min(0.09 * L, rmax / 2);
  if (!(rmax > rmin)) return [];
  const radii =
    n === 1
      ? [Math.sqrt(rmin * rmax)]
      : Array.from({ length: n }, (_, k) => rmin * Math.pow(rmax / rmin, k / (n - 1)));
  return radii.map((r): Pt => [w.x + ray[0] * r, w.y + ray[1] * r]);
}

function barSeeds(s: Sources, id: string, n: number): Pt[] {
  const b = s.bars.find((q) => q.id === id);
  if (!b) return [];
  const dx = b.x2 - b.x1;
  const dy = b.y2 - b.y1;
  const len = Math.hypot(dx, dy);
  if (!(len > 0)) return [];
  const [ax, ay] = [dx / len, dy / len];
  const [px, py] = [-ay, ax];
  const half = barWidth(b) / 2;
  const reach = BAR_REACH * len;
  const total = 2 * reach + 2 * half;
  const candidates = n;
  const kept: Pt[] = [];
  for (let i = 0; i < candidates; i++) {
    const t = ((i + 0.5) / candidates) * total;
    let at: Pt;
    let out: Pt;
    if (t < reach) {
      at = [b.x1 + ax * (reach - t) + px * half, b.y1 + ay * (reach - t) + py * half];
      out = [px, py];
    } else if (t < reach + 2 * half) {
      const u = t - reach - half;
      at = [b.x1 - px * u, b.y1 - py * u];
      out = [-ax, -ay];
    } else {
      const u = t - reach - 2 * half;
      at = [b.x1 + ax * u - px * half, b.y1 + ay * u - py * half];
      out = [-px, -py];
    }
    const seed: Pt = [at[0] + out[0] * 0.015 * len, at[1] + out[1] * 0.015 * len];
    const field = fieldAt(s, seed[0], seed[1], true);
    if (field[0] * out[0] + field[1] * out[1] > 0) kept.push(seed);
  }
  return kept;
}

function spread<T>(items: T[], n: number): T[] {
  if (items.length <= n) return items;
  return Array.from({ length: n }, (_, k) => items[Math.floor(((k + 0.5) * items.length) / n)]);
}

export function traceLines(
  s: Sources,
  id: string,
  count: number,
  f: Frame,
  budget: { left: number } = { left: MAX_TOTAL_STEPS }
): FieldLine[] {
  const bar = s.bars.some((b) => b.id === id);
  const seeds = bar ? barSeeds(s, id, BAR_CANDIDATES * count) : wireSeeds(s, id, count, f);
  const lines: FieldLine[] = [];
  for (const seed of seeds) {
    if (budget.left <= 0) break;
    const line = traceFrom(s, f, seed, !bar, budget);
    if (line.pts.length > 1) lines.push(line);
  }
  if (!bar) return lines;
  const landed = lines.filter((line) => {
    const [x, y] = line.pts[line.pts.length - 1];
    return s.bars.some((b) => inBar(b, x, y));
  });
  return spread(landed.length >= Math.min(count, 3) ? landed : lines, count);
}
