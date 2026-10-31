import type { Domain } from './types';
import { circuit } from '@/engine/circuit/domain';

export const DOMAINS: readonly Domain[] = [circuit];

export function domainOf(space: string | undefined): Domain | undefined {
  return DOMAINS.find((d) => d.space === space);
}
