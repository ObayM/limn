import { useScene } from '@/engine/runtime/SceneProvider';
import type { CircuitView } from '@/engine/circuit/domain';
import { circuitOf, isPart } from '@/engine/circuit/parts';
import type { SceneObject } from '@/engine/ir/types';

export function useCircuit(of?: SceneObject | SceneObject[]): CircuitView | null {
  const view = useScene().solved as CircuitView | null;
  const part = (Array.isArray(of) ? of : of ? [of] : []).find(isPart);
  return (part && view?.circuits?.[circuitOf(part)]) || view;
}
