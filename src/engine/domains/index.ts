import type { Domain } from './types';
import { circuit } from '@/engine/circuit/domain';
import { magnet } from '@/engine/magnet/domain';

export const DOMAINS: readonly Domain[] = [circuit, magnet];

export function domainOf(space: string | undefined): Domain | undefined {
  return DOMAINS.find((d) => d.space === space);
}
