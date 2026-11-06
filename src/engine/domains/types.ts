import type { SceneIR, SceneObject, Scope } from '@/engine/ir/types';

// a space with physics of its own, solved after every change, with readings it puts in scope
export interface Domain<Solved = unknown> {
  space: SceneIR['space']['type'];
  readings(objects: SceneObject[]): string[];
  scope(objects: SceneObject[], scope: Scope, space?: SceneIR['space']): Scope;
  solve(ir: SceneIR, scope: Scope): Solved & { scope: Scope };
}
