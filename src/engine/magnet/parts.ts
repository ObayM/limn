import type { SceneObject } from '@/engine/ir/types';

export type WireIR = Extract<SceneObject, { type: 'wire' }>;
export type FieldIR = Extract<SceneObject, { type: 'field' }>;
export type MagnetIR = Extract<SceneObject, { type: 'magnet' }>;
export type ProbeIR = Extract<SceneObject, { type: 'probe' }>;
export type LinesIR = Extract<SceneObject, { type: 'fieldlines' }>;

export const isWire = (o: SceneObject): o is WireIR => o.type === 'wire';
export const isField = (o: SceneObject): o is FieldIR => o.type === 'field';
export const isMagnet = (o: SceneObject): o is MagnetIR => o.type === 'magnet';
export const isProbe = (o: SceneObject): o is ProbeIR => o.type === 'probe';
export const isLines = (o: SceneObject): o is LinesIR => o.type === 'fieldlines';
export const isSource = (o: SceneObject) => isWire(o) || isField(o) || isMagnet(o);

export const READING = /^(B|Bx|By|Bz)_\w+$/;

export function magnetNames(objects: SceneObject[]): string[] {
  const wires = objects.filter(isWire);
  const names: string[] = [];
  for (const p of objects.filter(isProbe)) {
    names.push(`B_${p.id}`, `Bx_${p.id}`, `By_${p.id}`, `Bz_${p.id}`);
    for (const w of wires) names.push(`B_${w.id}_${p.id}`);
  }
  return names;
}
