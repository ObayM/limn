import { evalBool } from '@/engine/runtime/eval';
import type { Scope } from '@/engine/ir/types';
import type { CircuitView } from '@/engine/circuit/domain';
import { isClosed, isOpen, isThrown } from '@/engine/circuit/scene';
import type { PartIR } from '@/engine/circuit/parts';
import type { CoordSystem } from '@/engine/renderers/svg/types';

export type V2 = [number, number];
export type Placed = {
  a: V2;
  b: V2;
  u: V2;
  n: V2;
  mid: V2;
  length: number;
  angle: number;
  flip: 1 | -1;
  size: number;
  halfWidth: number;
  inner: boolean;
  closed: boolean;
  thrown: boolean;
  rested: boolean;
};

const REACH: Record<string, number> = {
  lamp: 62,
  battery: 62,
  resistor: 36,
  rheostat: 38,
  switch: 42,
  ammeter: 42,
  voltmeter: 42,
};
const HALF_WIDTH: Record<string, number> = {
  lamp: 20,
  battery: 26,
  resistor: 14,
  rheostat: 24,
  switch: 12,
  ammeter: 40,
  voltmeter: 40,
  wire: 6,
  switch2: 12,
};
const INNER = { reach: 108, halfWidth: 40 };
const BIGGEST = 0.85;

export const along = (a: V2, b: V2, k = 1): V2 => [a[0] + b[0] * k, a[1] + b[1] * k];
export const apart = (a: V2, b: V2) => Math.hypot(b[0] - a[0], b[1] - a[1]);
export const bearing = (a: V2, b: V2) => (Math.atan2(b[1] - a[1], b[0] - a[0]) * 180) / Math.PI;

export function placePart(part: PartIR, scope: Scope, cx: CoordSystem): Placed | null {
  const at = (p: [number, number]): V2 => [cx.toX(p[0]), cx.toY(p[1])];
  const thrown = part.kind === 'switch2' && isThrown(part, scope);
  const a = at(part.from);
  const b = at((thrown && part.to2) || part.to);
  if (![...a, ...b].every(Number.isFinite)) return null;
  const length = apart(a, b);
  const u: V2 = length ? [(b[0] - a[0]) / length, (b[1] - a[1]) / length] : [1, 0];
  const mid: V2 = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  const flip = (mid[0] - cx.W / 2) * -u[1] + (mid[1] - cx.H / 2) * u[0] < 0 ? -1 : 1;
  const inner = part.kind === 'battery' && part.inner !== undefined && evalBool(part.inner, scope);
  const reach = inner ? INNER.reach : (REACH[part.kind] ?? 0);
  const size = reach ? Math.min(BIGGEST, Math.max(0, (length / 2 - 4) / reach)) : 1;
  return {
    a,
    b,
    u,
    n: [-u[1] * flip, u[0] * flip],
    mid,
    length,
    angle: bearing(a, b),
    flip,
    size,
    halfWidth: (inner ? INNER.halfWidth : (HALF_WIDTH[part.kind] ?? 0)) * size,
    inner,
    closed: part.kind !== 'switch' || isClosed(part, scope),
    thrown,
    rested: part.kind === 'switch2' && isOpen(part, scope),
  };
}

export function leverOf(part: PartIR, at: Placed, cx: CoordSystem) {
  const [throwA, throwB] = [part.to, part.to2!].map((p): V2 => [cx.toX(p[0]), cx.toY(p[1])]);
  const first = bearing(at.a, throwA);
  const turn = ((bearing(at.a, throwB) - first + 540) % 360) - 180;
  return {
    throws: [throwA, throwB],
    heading: at.rested ? first + turn / 2 : first + (at.thrown ? turn : 0),
    length: at.rested ? 0.85 * Math.min(apart(at.a, throwA), apart(at.a, throwB)) : at.length,
  };
}
