import type { SceneIR, SceneObject, Scope } from '@/engine/ir/types';
import { circuit } from '@/engine/circuit/domain';

// a space with physics of its own, solved after every change, with readings it puts in scope
export interface Domain<Solved = unknown> {
  space: SceneIR['space']['type'];
  readings(objects: SceneObject[]): string[];
  scope(objects: SceneObject[], scope: Scope): Scope;
  solve(ir: SceneIR, scope: Scope): Solved & { scope: Scope };
}

export const DOMAINS: readonly Domain[] = [circuit];

export function domainOf(space: string | undefined): Domain | undefined {
  return DOMAINS.find((d) => d.space === space);
}
