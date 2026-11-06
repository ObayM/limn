import type { SceneIR, SceneObject, Scope } from '@/engine/ir/types';
import { evalBool, evalNumber } from '@/engine/runtime/eval';
import {
  DEFAULT_POLE,
  MU0,
  NOISE,
  SCALE,
  fieldAt,
  magnitude,
  wireField,
  type Sources,
  type V3,
} from './solve';
import { isField, isMagnet, isProbe, isWire } from './parts';

export interface MagnetSolution {
  sources: Sources;
  scope: Scope;
  probes: Record<string, { B: V3; drawn: V3 }>;
}

const clean = (v: number) =>
  Number.isFinite(v) && Math.abs(v) >= NOISE ? Number(v.toPrecision(12)) : 0;
const number = (e: Parameters<typeof evalNumber>[0], scope: Scope) => {
  const v = evalNumber(e, scope);
  return Number.isFinite(v) ? v : 0;
};
const visible = (o: SceneObject, scope: Scope) => !o.visibleIf || evalBool(o.visibleIf, scope);

function flowSign(flow: unknown, scope: Scope): 1 | -1 {
  if (flow === 'in') return -1;
  if (typeof flow === 'object' && flow !== null && 'bind' in flow)
    return scope[(flow as { bind: string }).bind] === 'in' ? -1 : 1;
  return 1;
}

export function resolveSources(
  objects: SceneObject[],
  scope: Scope,
  space?: SceneIR['space']
): Sources {
  const mu = space?.mu === undefined ? MU0 : number(space.mu, scope);
  const sources: Sources = {
    mu: mu > 0 ? mu : MU0,
    scale: SCALE[space?.unit ?? 'cm'],
    wires: [],
    uniforms: [],
    bars: [],
  };
  for (const o of objects) {
    if (!visible(o, scope)) continue;
    if (isWire(o)) {
      const I = number(o.I, scope);
      const [x1, y1] = [number(o.x1, scope), number(o.y1, scope)];
      if (o.x2 !== undefined && o.y2 !== undefined)
        sources.wires.push({
          id: o.id,
          kind: 'page',
          x1,
          y1,
          x2: number(o.x2, scope),
          y2: number(o.y2, scope),
          I,
        });
      else
        sources.wires.push({
          id: o.id,
          kind: 'perp',
          x: x1,
          y: y1,
          I: I * flowSign(o.flow, scope),
        });
    } else if (isField(o)) {
      const B = number(o.B, scope);
      const d = o.dir;
      let v: V3;
      if (typeof d === 'object' && 'angle' in d) {
        const a = (number(d.angle, scope) * Math.PI) / 180;
        v = [B * Math.cos(a), B * Math.sin(a), 0];
      } else v = [0, 0, B * flowSign(d, scope)];
      sources.uniforms.push({
        id: o.id,
        B: v,
        ...(o.region && {
          region: o.region.map((e) => number(e, scope)) as [number, number, number, number],
        }),
      });
    } else if (isMagnet(o)) {
      sources.bars.push({
        id: o.id,
        x1: number(o.x1, scope),
        y1: number(o.y1, scope),
        x2: number(o.x2, scope),
        y2: number(o.y2, scope),
        m: o.strength === undefined ? DEFAULT_POLE : number(o.strength, scope),
      });
    }
  }
  return sources;
}

export function solveScene(
  objects: SceneObject[],
  scope: Scope,
  space?: SceneIR['space']
): MagnetSolution {
  const sources = resolveSources(objects, scope, space);
  const out: Scope = {};
  const probes: MagnetSolution['probes'] = {};
  const live = new Map(sources.wires.map((w) => [w.id, w]));
  for (const o of objects) {
    if (!isProbe(o)) continue;
    const [x, y] = [number(o.x, scope), number(o.y, scope)];
    const B = fieldAt(sources, x, y);
    probes[o.id] = { B, drawn: fieldAt(sources, x, y, true) };
    out[`B_${o.id}`] = clean(magnitude(B));
    out[`Bx_${o.id}`] = clean(B[0]);
    out[`By_${o.id}`] = clean(B[1]);
    out[`Bz_${o.id}`] = clean(B[2]);
    for (const w of objects) {
      if (!isWire(w)) continue;
      const wire = live.get(w.id);
      out[`B_${w.id}_${o.id}`] = wire ? clean(magnitude(wireField(sources, wire, x, y))) : 0;
    }
  }
  return { sources, scope: out, probes };
}
