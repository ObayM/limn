import type { SceneIR, Scope } from '@/engine/ir/types';
import { evalNumber } from './eval';

export function clockNames(state: SceneIR['state']): string[] {
  return Object.keys(state).filter((k) => {
    const def = state[k];
    return def.type === 'number' && def.clock !== undefined;
  });
}

export function stepClocks(
  state: SceneIR['state'],
  scope: Scope,
  dt: number
): Record<string, number> {
  const out: Record<string, number> = {};
  for (const [key, def] of Object.entries(state)) {
    if (def.type !== 'number' || def.clock === undefined) continue;
    const rate = evalNumber(def.clock, scope);
    const from = scope[key];
    if (!rate || !Number.isFinite(rate) || typeof from !== 'number') continue;
    const to = from + rate * dt;
    out[key] = def.wrap ? ((to % def.wrap) + def.wrap) % def.wrap : to;
  }
  return out;
}

export function onlyClocksMoved(prev: Scope, next: Scope, clocks: string[]): boolean {
  if (!clocks.length || !clocks.some((k) => prev[k] !== next[k])) return false;
  const keys = new Set([...Object.keys(prev), ...Object.keys(next)]);
  for (const k of keys) if (!clocks.includes(k) && prev[k] !== next[k]) return false;
  return true;
}
