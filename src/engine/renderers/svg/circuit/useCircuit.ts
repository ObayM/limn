import { useScene } from '@/engine/runtime/SceneProvider';
import type { CircuitView } from '@/engine/circuit/domain';

export const useCircuit = () => useScene().solved as CircuitView | null;
