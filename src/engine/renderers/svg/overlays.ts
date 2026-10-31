import type { ReactNode } from 'react';
import type { SceneIR } from '@/engine/ir/types';
import type { CoordSystem } from './types';
import { useProbe } from './circuit/Probe';

// a domain's own layers in the plane renderer, under the objects and over them
export interface Overlay {
  under?: ReactNode;
  over?: ReactNode;
}

// hooks, each called on every render in this order so it may hold state of its own; the
// renderer draws what they return once it knows its coordinates
export const OVERLAYS: readonly ((ir: SceneIR) => (cx: CoordSystem) => Overlay)[] = [useProbe];
