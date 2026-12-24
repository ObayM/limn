import { evalNumber } from '@/engine/runtime/eval';
import type { Scope } from '@/engine/ir/types';
import type { Coord3 } from '@/engine/renderers/svg/types';

type V3 = [number, number, number];
type V2 = [number, number];

const CENTRE = new WeakMap<Coord3, V2>();

export function markCentre(cx: Coord3, objects: any[], scope: Scope) {
  const n = (p: unknown[]) => p.map((v) => evalNumber(v as never, scope));
  const all = objects
    .flatMap((o): number[][] => {
      if (o.type === 'point3') return [n([o.x, o.y, o.z])];
      if (o.type === 'plane3') return [n(o.through)];
      if (o.type === 'segment3') return [n([o.x1, o.y1, o.z1]), n([o.x2, o.y2, o.z2])];
      return o.type === 'polygon3' ? o.points.map(n) : [];
    })
    .filter((p) => p.every(Number.isFinite));
  const domains = [cx.xDomain, cx.yDomain, cx.zDomain];
  const middle = domains.map(([lo, hi], k) => {
    const at = all.map((p) => p[k]);
    return at.length ? (Math.min(...at) + Math.max(...at)) / 2 : (lo + hi) / 2;
  }) as V3;
  const [x, y] = cx.project3(...middle);
  CENTRE.set(cx, [x, y]);
}

export const centreOf = (cx: Coord3): V2 => CENTRE.get(cx) ?? [cx.W / 2, cx.H / 2];

export function awayFrom(cx: Coord3, [x, y]: V2): V2 {
  const [ox, oy] = centreOf(cx);
  const reach = Math.hypot(x - ox, y - oy);
  return reach < 12 ? [0, 1] : [(x - ox) / reach, (y - oy) / reach];
}

export function clearOfAxes(cx: Coord3, p: V3): V2 {
  const [x, y] = cx.project3(...p);
  const away = awayFrom(cx, [x, y]);
  const domains = [cx.xDomain, cx.yDomain, cx.zDomain];
  const rays = [0, 1, 2].flatMap((k): V2[] => {
    if (p[(k + 1) % 3] !== 0 || p[(k + 2) % 3] !== 0) return [];
    const next = [...p] as V3;
    next[k] += 1;
    const [nx, ny] = cx.project3(...next);
    const length = Math.hypot(nx - x, ny - y);
    if (length < 1) return [];
    const u: V2 = [(nx - x) / length, (ny - y) / length];
    const [lo, hi] = domains[k];
    return [...(p[k] < hi ? [u] : []), ...(p[k] > lo ? [[-u[0], -u[1]] as V2] : [])];
  });
  if (!rays.length) return away;
  const dot = (a: V2, b: V2) => a[0] * b[0] + a[1] * b[1];
  const ways = Array.from({ length: 24 }, (_, i): V2 => {
    const t = (i * Math.PI) / 12;
    return [Math.cos(t), Math.sin(t)];
  });
  const score = (way: V2) =>
    Math.min(...rays.map((ray) => Math.acos(Math.min(1, Math.max(-1, dot(way, ray)))))) +
    0.25 * dot(way, away);
  return ways.reduce((best, way) => (score(way) > score(best) ? way : best));
}
