import type { SpaceModule } from './ctx';
import { circuitSpace } from '../constructs/circuit/space';
import { magnetSpace } from '../constructs/magnet/space';

export const SPACE_MODULES: readonly SpaceModule[] = [circuitSpace, magnetSpace];

export function spaceModule(space: string): SpaceModule | undefined {
  return SPACE_MODULES.find((m) => m.space === space);
}
