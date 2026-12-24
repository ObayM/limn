import type { CircuitView } from '@/engine/circuit/domain';
import { nodeKey, type PartIR } from '@/engine/circuit/parts';
import type { SceneIR, Scope } from '@/engine/ir/types';
import { CARRIERS, type Carriers } from '@/engine/ir/schema';

export const texOf = (text: string) =>
  text.length > 2 && text.startsWith('$') && text.endsWith('$') ? text.slice(1, -1) : null;

export const texWidth = (tex: string) =>
  tex.replace(/\\[A-Za-z]+/g, 'x').replace(/[{}^_]/g, '').length * 9;

export function carriersOf(carriers: SceneIR['space']['carriers'], scope: Scope): Carriers {
  if (!carriers) return 'conventional';
  if (typeof carriers === 'string') return carriers;
  const picked = scope[carriers.bind];
  return CARRIERS.find((c) => c === picked) ?? 'conventional';
}

export function meterValue(part: PartIR, circuit: CircuitView | null): number {
  if (!circuit || circuit.short) return NaN;
  if (part.kind === 'ammeter') return Math.abs(circuit.I[part.id] ?? 0);
  if (part.kind !== 'voltmeter') return NaN;
  const drop = (circuit.V[nodeKey(part.from)] ?? NaN) - (circuit.V[nodeKey(part.to)] ?? NaN);
  return Number.isFinite(drop) ? Math.abs(drop) : 0;
}
