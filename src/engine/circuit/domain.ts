import type { SceneIR, SceneObject, Scope } from '@/engine/ir/types';
import type { Domain } from '@/engine/domains/types';
import { circuitGroups, circuitNames, isPart } from './parts';
import { circuitReference, solveScene, type CircuitReference, type CircuitSolution } from './scene';

type OneCircuit = CircuitSolution & CircuitReference;

export type CircuitView = OneCircuit & { circuits?: Record<number, OneCircuit> };

const references = new WeakMap<SceneIR, Record<number, CircuitReference>>();

function referencesOf(ir: SceneIR): Record<number, CircuitReference> {
  let refs = references.get(ir);
  if (!refs) {
    const groups = circuitGroups(ir.objects.filter(isPart));
    refs =
      groups.length <= 1
        ? { 0: circuitReference(ir) }
        : Object.fromEntries(
            groups.map((g) => [g[0].circuit ?? 0, circuitReference({ ...ir, objects: g })])
          );
    references.set(ir, refs);
  }
  return refs;
}

export const circuit: Domain<CircuitView> = {
  space: 'circuit',
  readings: circuitNames,
  scope: (objects: SceneObject[], scope: Scope) => solveScene(objects, scope).scope,
  solve(ir, scope) {
    const { circuits: each, ...solved } = solveScene(ir.objects, scope);
    const refs = referencesOf(ir);
    if (!each) return { ...solved, ...refs[0] };
    const circuits: Record<number, OneCircuit> = {};
    for (const [k, one] of Object.entries(each))
      circuits[Number(k)] = { ...one, ...refs[Number(k)] };
    return { ...solved, ...refs[Number(Object.keys(each)[0])], circuits };
  },
};
