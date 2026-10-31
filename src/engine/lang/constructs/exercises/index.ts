import type { Stmt } from '../../ast';
import { emitQuiz } from './quiz';
import { emitNumeric } from './numeric';
import { emitBuild } from './build';
import { emitHotspot } from './hotspot';
import { emitSketch } from './sketch';
import { emitMatch } from './match';
import { emitOrder } from './order';
import { emitSort } from './sort';
import { emitTable } from './table';
import { emitMoves } from './moves';
import { emitEssay } from './essay';

export const EXERCISES = {
  quiz: emitQuiz,
  numeric: emitNumeric,
  build: emitBuild,
  hotspot: emitHotspot,
  sketch: emitSketch,
  match: emitMatch,
  order: emitOrder,
  sort: emitSort,
  table: emitTable,
  moves: emitMoves,
  essay: emitEssay,
};

export type ExerciseStmt = Extract<Stmt, { k: keyof typeof EXERCISES }>;
export type ExerciseOut = ReturnType<(typeof EXERCISES)[keyof typeof EXERCISES]>;

export function isExercise(s: Stmt): s is ExerciseStmt {
  return Object.hasOwn(EXERCISES, s.k);
}

export function emitExercise(s: ExerciseStmt): ExerciseOut {
  return (EXERCISES[s.k] as (s: ExerciseStmt) => ExerciseOut)(s);
}
