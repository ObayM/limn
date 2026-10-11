import type { SceneObject } from '@/engine/ir/types';

export type PartIR = Extract<SceneObject, { type: 'part' }>;

const round = (v: number) => Math.round(v * 1e6) / 1e6;
export const nodeKey = ([x, y]: [number, number]) => `${round(x)},${round(y)}`;

export const isPart = (o: SceneObject): o is PartIR => o.type === 'part';
export const isAutoId = (id: string) => id.startsWith('__');

export function circuitNames(objects: SceneObject[]): string[] {
  const parts = objects.filter(isPart);
  const names: string[] = [];
  for (const p of parts) {
    if (isAutoId(p.id)) continue;
    if (p.kind === 'node') names.push(`V_${p.id}`);
    else names.push(`I_${p.id}`, `V_${p.id}`, `P_${p.id}`);
  }
  if (parts.filter((p) => p.kind === 'battery').length === 1) names.push('Req');
  names.push('short');
  return names;
}
