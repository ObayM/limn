import type { SceneObject } from '@/engine/ir/types';

export type PartIR = Extract<SceneObject, { type: 'part' }>;

const round = (v: number) => Math.round(v * 1e6) / 1e6;
export const nodeKey = ([x, y]: [number, number]) => `${round(x)},${round(y)}`;

export const isPart = (o: SceneObject): o is PartIR => o.type === 'part';
export const isAutoId = (id: string) => id.startsWith('__');
export const circuitOf = (p: PartIR) => p.circuit ?? 0;

type Point = [number, number];
export const endsOf = (p: PartIR): Point[] => (p.to2 ? [p.from, p.to, p.to2] : [p.from, p.to]);
export const legsOf = (p: PartIR): [Point, Point][] =>
  p.to2
    ? [
        [p.from, p.to],
        [p.from, p.to2],
      ]
    : [[p.from, p.to]];

export function circuitGroups(parts: PartIR[]): PartIR[][] {
  const groups = new Map<number, PartIR[]>();
  for (const p of parts) groups.set(circuitOf(p), [...(groups.get(circuitOf(p)) ?? []), p]);
  return [...groups].sort(([a], [b]) => a - b).map(([, group]) => group);
}

export function circuitNames(objects: SceneObject[], many = false): string[] {
  const parts = objects.filter(isPart);
  const several = many || parts.some((p) => p.circuit !== undefined);
  const names: string[] = [];
  for (const p of parts) {
    if (isAutoId(p.id)) continue;
    if (p.kind === 'node') names.push(`V_${p.id}`);
    else if (p.kind === 'switch2') names.push(`I_${p.id}`);
    else names.push(`I_${p.id}`, `V_${p.id}`, `P_${p.id}`);
  }
  for (const group of circuitGroups(parts)) {
    const batteries = group.filter((p) => p.kind === 'battery');
    if (batteries.length === 1 && !isAutoId(batteries[0].id))
      names.push(`Req_${batteries[0].id}`, `short_${batteries[0].id}`);
  }
  if (!several) {
    if (parts.filter((p) => p.kind === 'battery').length === 1) names.push('Req');
    names.push('short');
  }
  return names;
}
