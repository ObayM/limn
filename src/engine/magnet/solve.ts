export const MU0 = 4e-7 * Math.PI;
export const DEFAULT_POLE = 1;
export const POLE_INSET = 0.12;
export const BAR_WIDTH = 0.28;
export const NEUTRAL = 1e-9;
export const NOISE = 1e-15;

const MIN_D = 1e-4;

export type V3 = [number, number, number];

export type Wire =
  | { id: string; kind: 'perp'; x: number; y: number; I: number }
  | { id: string; kind: 'page'; x1: number; y1: number; x2: number; y2: number; I: number };

export interface Uniform {
  id: string;
  B: V3;
  region?: [number, number, number, number];
}

export interface Bar {
  id: string;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  m: number;
}

export interface Sources {
  mu: number;
  scale: number;
  wires: Wire[];
  uniforms: Uniform[];
  bars: Bar[];
}

export const EMPTY: Sources = { mu: MU0, scale: 0.01, wires: [], uniforms: [], bars: [] };

export const SCALE = { cm: 0.01, m: 1 } as const;

const ZERO: V3 = [0, 0, 0];
const finite = (v: number) => (Number.isFinite(v) ? v : 0);

export function wireField(s: Sources, w: Wire, x: number, y: number): V3 {
  const k = s.mu * w.I;
  if (w.kind === 'perp') {
    const rx = (x - w.x) * s.scale;
    const ry = (y - w.y) * s.scale;
    const d2 = Math.max(rx * rx + ry * ry, MIN_D * MIN_D);
    const f = k / (2 * Math.PI * d2);
    return [finite(-ry * f), finite(rx * f), 0];
  }
  const dx = w.x2 - w.x1;
  const dy = w.y2 - w.y1;
  const len = Math.hypot(dx, dy);
  if (!(len > 0)) return ZERO;
  const side = ((dx / len) * (y - w.y1) - (dy / len) * (x - w.x1)) * s.scale;
  const f = k / (2 * Math.PI * Math.max(side * side, MIN_D * MIN_D));
  return [0, 0, finite(side * f)];
}

export function uniformField(u: Uniform, x: number, y: number): V3 {
  const r = u.region;
  if (r) {
    const [x0, x1] = [Math.min(r[0], r[2]), Math.max(r[0], r[2])];
    const [y0, y1] = [Math.min(r[1], r[3]), Math.max(r[1], r[3])];
    if (x < x0 || x > x1 || y < y0 || y > y1) return ZERO;
  }
  return u.B;
}

export function poles(b: Bar): [number, number, number, number, number, number] {
  const dx = b.x2 - b.x1;
  const dy = b.y2 - b.y1;
  return [
    b.x1 + dx * POLE_INSET,
    b.y1 + dy * POLE_INSET,
    b.x2 - dx * POLE_INSET,
    b.y2 - dy * POLE_INSET,
    b.m,
    -b.m,
  ];
}

export function barField(s: Sources, b: Bar, x: number, y: number): V3 {
  const [nx, ny, sx, sy] = poles(b);
  let bx = 0;
  let by = 0;
  for (const [px, py, m] of [
    [nx, ny, b.m],
    [sx, sy, -b.m],
  ]) {
    const rx = (x - px) * s.scale;
    const ry = (y - py) * s.scale;
    const r = Math.max(Math.hypot(rx, ry), MIN_D);
    const f = (s.mu * m) / (4 * Math.PI * r * r * r);
    bx += rx * f;
    by += ry * f;
  }
  return [finite(bx), finite(by), 0];
}

export function fieldAt(s: Sources, x: number, y: number, magnets = false): V3 {
  let bx = 0;
  let by = 0;
  let bz = 0;
  const add = (v: V3) => {
    bx += v[0];
    by += v[1];
    bz += v[2];
  };
  for (const w of s.wires) add(wireField(s, w, x, y));
  for (const u of s.uniforms) add(uniformField(u, x, y));
  if (magnets) for (const b of s.bars) add(barField(s, b, x, y));
  return [bx, by, bz];
}

export const planeMagnitude = (v: V3) => Math.hypot(v[0], v[1]);
export const magnitude = (v: V3) => Math.hypot(v[0], v[1], v[2]);
