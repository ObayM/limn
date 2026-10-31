import type { SpaceModule } from './ctx';
import { circuitSpace } from '../constructs/circuit/space';

export const SPACE_MODULES: readonly SpaceModule[] = [circuitSpace];

export function spaceModule(space: string): SpaceModule | undefined {
  return SPACE_MODULES.find((m) => m.space === space);
}
