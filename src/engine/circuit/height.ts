import type { SceneObject, Scope } from '@/engine/ir/types';
import { evalBool } from '@/engine/runtime/eval';
import { STROKE } from '@/engine/colors';
import { isClosed, isOpen, isThrown, type CircuitSolution } from './scene';
import { potentialColor } from './colors';
import { isPart, legsOf, nodeKey, type PartIR } from './parts';

export const HEIGHT_SHARE = 0.4;
const SLOPE_STEPS = 8;

type V3 = [number, number, number];
export type HeightObject = Record<string, unknown> & { type: 'segment3' | 'polygon3' };

export interface HeightScene {
  objects: HeightObject[];
  xDomain: [number, number];
  yDomain: [number, number];
  zDomain: [number, number];
}

export function heightScene(
  objects: SceneObject[],
  solved: Pick<CircuitSolution, 'V' | 'short'>,
  vmax: number,
  domain: { x: [number, number]; y: [number, number] },
  scope: Scope
): HeightScene {
  const width = domain.x[1] - domain.x[0];
  const top = HEIGHT_SHARE * width;
  const k = solved.short || !(vmax > 0) ? 0 : top / vmax;
  const potential = (pt: [number, number]) => {
    const v = solved.V[nodeKey(pt)];
    return v !== undefined && Number.isFinite(v) ? v : 0;
  };
  const colorAt = (pt: [number, number]) =>
    potentialColor(solved.V[nodeKey(pt)], vmax, solved.short);

  const out: HeightObject[] = [];
  let n = 0;
  const seg = (a: V3, b: V3, color: string, extra: Record<string, unknown> = {}) =>
    out.push({
      id: `__h${n++}`,
      type: 'segment3',
      x1: a[0],
      y1: a[1],
      z1: a[2],
      x2: b[0],
      y2: b[1],
      z2: b[2],
      color,
      ...extra,
    });
  const rise = (a: V3, b: V3, from: number, to: number, extra?: Record<string, unknown>) => {
    for (let i = 0; i < SLOPE_STEPS; i++) {
      const [s, e] = [i / SLOPE_STEPS, (i + 1) / SLOPE_STEPS];
      const lerp = (t: number): V3 => [
        a[0] + (b[0] - a[0]) * t,
        a[1] + (b[1] - a[1]) * t,
        a[2] + (b[2] - a[2]) * t,
      ];
      const mid = from + (to - from) * ((s + e) / 2);
      seg(lerp(s), lerp(e), potentialColor(mid, vmax, solved.short), extra);
    }
  };

  const parts = objects
    .filter(isPart)
    .filter((p: PartIR) => !p.visibleIf || evalBool(p.visibleIf, scope));

  for (const p of parts) {
    if (p.kind === 'node' || p.kind === 'voltmeter') continue;
    for (const [from, to] of legsOf(p))
      seg([from[0], from[1], 0], [to[0], to[1], 0], 'neutral', {
        context: true,
        style: 'dashed',
      });
  }

  for (const p of parts) {
    if (p.kind === 'node' || p.kind === 'voltmeter') continue;
    const a: V3 = [p.from[0], p.from[1], k * potential(p.from)];
    const b: V3 = [p.to[0], p.to[1], k * potential(p.to)];
    if (p.kind === 'switch' && !isClosed(p, scope)) continue;
    if (p.kind === 'switch2') {
      if (isOpen(p, scope)) continue;
      const throwTo = (isThrown(p, scope) ? p.to2 : p.to) ?? p.to;
      const c: V3 = [throwTo[0], throwTo[1], k * potential(throwTo)];
      seg(a, c, colorAt(p.from), { strokeWidth: STROKE.hero });
      continue;
    }
    if (p.kind === 'resistor' || p.kind === 'lamp' || p.kind === 'rheostat') {
      rise(a, b, potential(p.from), potential(p.to), { strokeWidth: STROKE.hero });
      continue;
    }
    if (p.kind === 'battery') {
      const [low, high] = a[2] <= b[2] ? [a, b] : [b, a];
      const mid: [number, number] = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
      const lowV = Math.min(potential(p.from), potential(p.to));
      const highV = Math.max(potential(p.from), potential(p.to));
      seg(low, [mid[0], mid[1], low[2]], colorAt(low === a ? p.from : p.to), {
        strokeWidth: STROKE.hero,
      });
      rise([mid[0], mid[1], low[2]], [mid[0], mid[1], high[2]], lowV, highV, {
        strokeWidth: STROKE.hero,
      });
      seg([mid[0], mid[1], high[2]], high, colorAt(high === a ? p.from : p.to), {
        strokeWidth: STROKE.hero,
      });
      continue;
    }
    seg(a, b, colorAt(p.from), { strokeWidth: STROKE.hero });
  }

  return {
    objects: out,
    xDomain: domain.x,
    yDomain: domain.y,
    zDomain: [0, top * 1.1],
  };
}
