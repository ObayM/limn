import type { Stmt } from '../../ast';
import type { ParserCtx } from '../../parse/ctx';
import { emitQuiz, parseQuiz } from './quiz';
import { emitNumeric, parseNumeric } from './numeric';
import { emitName, parseName } from './name';
import { emitConfiguration, parseConfiguration } from './configuration';
import { emitBuild, parseBuild } from './build';
import { emitHotspot, parseHotspot } from './hotspot';
import { emitSketch, parseSketch } from './sketch';
import { emitMatch, parseMatch } from './match';
import { emitOrder, parseOrder } from './order';
import { emitSort, parseSort } from './sort';
import { emitTable, parseTable } from './table';
import { emitMoves, parseMoves } from './moves';
import { emitEssay, parseEssay } from './essay';
import { emitMark, parseMark } from './mark';
import { emitPlace, parsePlace } from './place';
import { emitReach, parseReach } from './reach';

export const EXERCISES = {
  quiz: { parse: parseQuiz, emit: emitQuiz },
  numeric: { parse: parseNumeric, emit: emitNumeric },
  name: { parse: parseName, emit: emitName },
  configuration: { parse: parseConfiguration, emit: emitConfiguration },
  build: { parse: parseBuild, emit: emitBuild },
  hotspot: { parse: parseHotspot, emit: emitHotspot },
  sketch: { parse: parseSketch, emit: emitSketch },
  match: { parse: parseMatch, emit: emitMatch },
  order: { parse: parseOrder, emit: emitOrder },
  sort: { parse: parseSort, emit: emitSort },
  table: { parse: parseTable, emit: emitTable },
  moves: { parse: parseMoves, emit: emitMoves },
  essay: { parse: parseEssay, emit: emitEssay },
  mark: { parse: parseMark, emit: emitMark },
  place: { parse: parsePlace, emit: emitPlace },
  reach: { parse: parseReach, emit: emitReach },
};

export type ExerciseStmt = Extract<Stmt, { k: keyof typeof EXERCISES }>;
export type ExerciseOut = ReturnType<(typeof EXERCISES)[keyof typeof EXERCISES]['emit']>;

const PARSERS = new Map<string, (p: ParserCtx, ln: number) => Stmt>(
  Object.entries(EXERCISES).map(([k, x]) => [k, x.parse])
);

export function isExercise(s: Stmt): s is ExerciseStmt {
  return PARSERS.has(s.k);
}

export function emitExercise(s: ExerciseStmt): ExerciseOut {
  return (EXERCISES[s.k].emit as (s: ExerciseStmt) => ExerciseOut)(s);
}

export function exerciseParser(word: string): ((p: ParserCtx, ln: number) => Stmt) | undefined {
  return PARSERS.get(word);
}
