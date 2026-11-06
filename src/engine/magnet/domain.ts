import type { Domain } from '@/engine/domains/types';
import { magnetNames } from './parts';
import { solveScene, type MagnetSolution } from './scene';

export type MagnetView = MagnetSolution;

export const magnet: Domain<MagnetView> = {
  space: 'magnet',
  readings: magnetNames,
  scope: (objects, scope, space) => solveScene(objects, scope, space).scope,
  solve: (ir, scope) => solveScene(ir.objects, scope, ir.space),
};
