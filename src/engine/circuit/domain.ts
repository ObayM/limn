import type { SceneIR, SceneObject, Scope } from '@/engine/ir/types';
import type { Domain } from '@/engine/domains/types';
import { circuitNames } from './parts';
import { circuitReference, solveScene, type CircuitReference, type CircuitSolution } from './scene';

export type CircuitView = CircuitSolution & CircuitReference;

const references = new WeakMap<SceneIR, CircuitReference>();

function referenceOf(ir: SceneIR): CircuitReference {
  let ref = references.get(ir);
  if (!ref) references.set(ir, (ref = circuitReference(ir)));
  return ref;
}

export const circuit: Domain<CircuitView> = {
  space: 'circuit',
  readings: circuitNames,
  scope: (objects: SceneObject[], scope: Scope) => solveScene(objects, scope).scope,
  solve: (ir, scope) => ({ ...solveScene(ir.objects, scope), ...referenceOf(ir) }),
};
