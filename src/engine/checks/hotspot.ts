import { pointInRegion } from './geometry';

type Box = { x: number; y: number; w: number; h: number };

const isTap = (t: unknown): t is [number, number] =>
  Array.isArray(t) && typeof t[0] === 'number' && typeof t[1] === 'number';

export function tracePath(path: readonly Box[], taps: unknown) {
  let reached = 0;
  let misses = 0;
  let lastMissed = false;
  for (const tap of Array.isArray(taps) ? taps.filter(isTap) : []) {
    if (reached === path.length) break;
    lastMissed = !pointInRegion(tap, { kind: 'rect', ...path[reached] });
    if (lastMissed) misses++;
    else reached++;
  }
  return { reached, misses, lastMissed, done: reached === path.length };
}
