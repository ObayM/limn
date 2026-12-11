type Miss = { units: readonly number[]; why?: string };
interface Marked {
  right: readonly number[];
  misses?: readonly Miss[];
}

export type UnitResult = 'right' | 'wrong' | 'missed' | null;

const tapped = (v: unknown): number[] =>
  Array.isArray(v) ? v.filter((u): u is number => Number.isInteger(u)) : [];

export function isMark(ex: Marked, v: unknown): boolean {
  const on = new Set(tapped(v));
  return on.size === ex.right.length && ex.right.every((u) => on.has(u));
}

export function toggleUnit(v: unknown, unit: number): number[] {
  const on = tapped(v);
  return on.includes(unit) ? on.filter((u) => u !== unit) : [...on, unit].sort((a, b) => a - b);
}

export const missHit =
  (_ex: Marked, v: unknown) =>
  (m: Miss): boolean =>
    m.units.some((u) => tapped(v).includes(u));

export function unitResult(ex: Marked, v: unknown, unit: number): UnitResult {
  const marked = ex.right.includes(unit);
  if (tapped(v).includes(unit)) return marked ? 'right' : 'wrong';
  return marked ? 'missed' : null;
}

export function markScore(ex: Marked, v: unknown) {
  const on = tapped(v);
  const found = on.filter((u) => ex.right.includes(u)).length;
  return { found, total: ex.right.length, extra: on.length - found };
}

export const markWhys = (ex: Marked, v: unknown): string[] =>
  (ex.misses ?? []).filter((m) => m.why && missHit(ex, v)(m)).map((m) => m.why!);
