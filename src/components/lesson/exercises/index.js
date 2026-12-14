// v2 checkable registry — keyed by exercise.kind, operating on the whole slide
// (reads slide.exercise). same {initial, isComplete, check} contract the player
// drives its Check button off, so a new exercise kind is just a new entry here
// plus its component in SlideView.

import {
  pointInRegion,
  curveNearPoints,
  curveMatchesExpr,
  pointsNearTargets,
  distToPolyline,
  slope as slopeOf,
} from '@/engine/checks/geometry';
import { evalNum } from '@/engine/expr';
import { sameAnswer, parseNumber, isNumberAnswer, withinTolerance } from './answers';
import { leftoverExpr, wrongHit } from '@/engine/checks/expression';
import { isName, wrongNameHit } from '@/engine/checks/name';
import { isConfiguration, wrongConfigurationHit } from '@/engine/checks/configuration';
import {
  blankAnswer,
  blankHit,
  blankWrongs,
  isWordBlank,
  tableMissHit,
  wrongTarget,
} from '@/engine/checks/table';
import { isMark, missHit } from '@/engine/checks/mark';
import { tracePath } from '@/engine/checks/hotspot';
import { isPlaceComplete, isPlaced, missHit as placeMissHit } from '@/engine/checks/place';
import { isReached, reachMissHit, reachSolution, reachStart } from '@/engine/checks/reach';

const sameSequence = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);

const flatBlanks = (ex) => ex.rows.flat().filter((cell) => cell.blank);

// declared order, not display order: the tray shuffles, the value must not
export const sortItems = (ex) =>
  ex.bins.flatMap((b, bin) => b.items.map((text) => ({ text, bin })));

const SOLUTION_SAMPLES = 60;

const missesHit = (misses = [], hit) => {
  const hits = misses.flatMap((m, i) => (hit(m) ? [i] : []));
  return hits.length ? { miss: hits.join(',') } : {};
};

function regionCentre(region) {
  if (region.kind === 'rect') return [region.x + region.w / 2, region.y + region.h / 2];
  if (region.kind === 'circle') return [region.x, region.y];
  const n = region.points.length;
  const mean = [0, 1].map((k) => region.points.reduce((sum, p) => sum + p[k], 0) / n);
  if (pointInRegion(mean, region)) return mean;
  for (let i = 0; i < n; i++) {
    for (let j = i + 2; j < n; j++) {
      const mid = [0, 1].map((k) => (region.points[i][k] + region.points[j][k]) / 2);
      if (pointInRegion(mid, region)) return mid;
    }
  }
  return mean;
}

function sketchSolution(ex) {
  if (ex.mode === 'points') return ex.targets;
  if (ex.mode === 'line') {
    return [
      [ex.through[0] - 1, ex.through[1] - ex.slope],
      [ex.through[0] + 1, ex.through[1] + ex.slope],
    ];
  }
  if (ex.follows !== undefined && ex.over) {
    const [a, b] = ex.over;
    const line = [];
    for (let i = 0; i <= SOLUTION_SAMPLES; i++) {
      const x = a + ((b - a) * i) / SOLUTION_SAMPLES;
      const y = evalNum(ex.follows, { x });
      if (Number.isFinite(y)) line.push([x, y]);
    }
    return line;
  }
  return [...(ex.targets ?? [])].sort((p, q) => p[0] - q[0]);
}

export const ESSAY_GRADES = ['got', 'partly', 'missed'];
const ESSAY_RECALL = { got: 'good', partly: 'hard', missed: 'again' };

export const exercises = {
  quiz: {
    initial: () => null,
    isComplete: (_slide, v) => v !== null,
    check: (slide, v) => v === slide.exercise.correct,
    solution: (slide) => slide.exercise.correct,
    trace: (_slide, v) => ({ pick: v }),
  },
  numeric: {
    initial: () => '',
    isComplete: (slide, v) => isNumberAnswer(v) || leftoverExpr(v, slide.exercise.unit) !== null,
    check: (slide, v) => {
      const n = parseNumber(v);
      if (Number.isNaN(n)) return false;
      return slide.exercise.answers.some((a) => withinTolerance(n, a, slide.exercise));
    },
    solution: (slide) => String(slide.exercise.answers[0]),
    trace: (slide, v) => {
      const hit = (slide.exercise.wrong ?? []).findIndex(wrongHit(slide.exercise, v));
      return hit < 0 ? {} : { wrong: hit };
    },
  },
  name: {
    initial: () => '',
    isComplete: (_slide, v) => typeof v === 'string' && v.trim() !== '',
    check: (slide, v) => isName(slide.exercise, v),
    solution: (slide) => slide.exercise.answers[0],
    trace: (slide, v) => {
      const hit = (slide.exercise.wrong ?? []).findIndex(wrongNameHit(slide.exercise, v));
      return hit < 0 ? {} : { wrong: hit };
    },
  },
  configuration: {
    initial: (slide) => slide.exercise.answer.map((a) => '0'.repeat(a.length)),
    isComplete: (slide, v) => Array.isArray(v) && v.length === slide.exercise.answer.length,
    check: (slide, v) => isConfiguration(slide.exercise, v),
    solution: (slide) => [...slide.exercise.answer],
    trace: (slide, v) => {
      const hit = (slide.exercise.wrong ?? []).findIndex(wrongConfigurationHit(slide.exercise, v));
      return hit < 0 ? {} : { wrong: hit };
    },
  },
  build: {
    initial: () => [],
    isComplete: (slide, v) => v && v.length === slide.exercise.slots,
    check: (slide, v) => v && slide.exercise.answers.some((ans) => sameSequence(ans, v)),
    solution: (slide) => slide.exercise.answers[0],
    trace: (slide, v) =>
      missesHit(slide.exercise.misses, (m) => Array.isArray(v) && v.includes(m.token)),
  },
  hotspot: {
    initial: (slide) => (slide?.exercise.path ? [] : null),
    isComplete: (slide, v) =>
      slide.exercise.path ? tracePath(slide.exercise.path, v).done : Array.isArray(v),
    check: (slide, v) => {
      const { path, target } = slide.exercise;
      if (!path) return Array.isArray(v) && pointInRegion(v, target);
      const trace = tracePath(path, v);
      return trace.done && trace.misses === 0;
    },
    solution: (slide) =>
      slide.exercise.path
        ? slide.exercise.path.map((b) => regionCentre({ kind: 'rect', ...b }))
        : regionCentre(slide.exercise.target),
  },
  sketch: {
    initial: () => null,
    isComplete: (slide, v) => {
      if (!Array.isArray(v)) return false;
      const ex = slide.exercise;
      return ex.mode === 'points' ? v.length >= ex.targets.length : v.length >= 2;
    },
    check: (slide, v) => {
      if (!Array.isArray(v) || v.length < 2) return false;
      const ex = slide.exercise;
      if (ex.mode === 'points') return pointsNearTargets(v, ex.targets, ex.tol);
      if (ex.mode === 'line') {
        const a = v[0];
        const b = v[v.length - 1];
        const drawnSlope = slopeOf(a, b);
        if (!Number.isFinite(drawnSlope) || Math.abs(drawnSlope - ex.slope) > ex.slopeTol) {
          return false;
        }
        return distToPolyline(ex.through, [a, b]) <= ex.tol;
      }
      if (ex.follows && !curveMatchesExpr(v, ex.follows, ex.over, ex.tol)) return false;
      return curveNearPoints(v, ex.targets ?? [], ex.tol);
    },
    solution: (slide) => sketchSolution(slide.exercise),
  },
  match: {
    initial: (slide) => new Array(slide.exercise.pairs.length).fill(null),
    isComplete: (slide, v) =>
      Array.isArray(v) && v.length === slide.exercise.pairs.length && v.every((x) => x != null),
    check: (slide, v) =>
      Array.isArray(v) && slide.exercise.pairs.every((p, i) => sameAnswer(v[i], p.right)),
    solution: (slide) => slide.exercise.pairs.map((p) => p.right),
    trace: (slide, v) => {
      const ex = slide.exercise;
      return missesHit(ex.misses, (m) =>
        ex.pairs.some((p, i) => p.left === m.left && sameAnswer(v?.[i], m.right))
      );
    },
  },
  order: {
    initial: () => [],

    isComplete: (slide, v) => Array.isArray(v) && v.length === slide.exercise.items.length,
    check: (slide, v) => {
      if (!Array.isArray(v)) return false;
      const bank = [...slide.exercise.items, ...(slide.exercise.decoys ?? [])];
      return sameSequence(
        v.map((i) => bank[i]),
        slide.exercise.items
      );
    },
    solution: (slide) => slide.exercise.items.map((_, i) => i),
  },
  sort: {
    initial: (slide) => new Array(sortItems(slide.exercise).length).fill(null),
    isComplete: (slide, v) => {
      const items = sortItems(slide.exercise);
      return Array.isArray(v) && v.length === items.length && v.every((b) => b != null);
    },
    check: (slide, v) => {
      const items = sortItems(slide.exercise);
      if (!Array.isArray(v) || v.length !== items.length) return false;
      return items.every((it, i) => v[i] === it.bin);
    },
    solution: (slide) => sortItems(slide.exercise).map((it) => it.bin),
  },
  table: {
    initial: (slide) => new Array(flatBlanks(slide.exercise).length).fill(''),
    isComplete: (slide, v) => {
      const blanks = flatBlanks(slide.exercise);
      return (
        Array.isArray(v) &&
        v.length === blanks.length &&
        v.every((s, i) => (isWordBlank(blanks[i]) ? s !== '' : isNumberAnswer(s)))
      );
    },
    // full correctness (all blanks right); the component surfaces per-blank
    // partial credit for display, but Continue is gated by `checked` alone,
    // same as every other exercise kind — a partial score never blocks it
    check: (slide, v) => {
      const blanks = flatBlanks(slide.exercise);
      if (!Array.isArray(v) || v.length !== blanks.length) return false;
      return blanks.every((b, i) => blankHit(slide.exercise, v[i], blankAnswer(b)));
    },
    solution: (slide) => flatBlanks(slide.exercise).map((b) => String(blankAnswer(b))),
    trace: (slide, v) => {
      const hits = flatBlanks(slide.exercise).flatMap((b, i) => {
        const w = blankWrongs(b).findIndex((line) =>
          blankHit(slide.exercise, v?.[i], wrongTarget(line))
        );
        return w < 0 ? [] : [`${i}:${w}`];
      });
      return {
        ...(hits.length && { wrong: hits.join(',') }),
        ...missesHit(slide.exercise.misses, tableMissHit(slide.exercise, v)),
      };
    },
  },
  moves: {
    initial: (slide) => slide.exercise.steps.map(() => []),
    isComplete: (slide, v) =>
      Array.isArray(v) &&
      v.length === slide.exercise.steps.length &&
      slide.exercise.steps.every((st, i) => Array.isArray(v[i]) && v[i].at(-1) === st.correct),
    check: (slide, v) =>
      Array.isArray(v) &&
      v.length === slide.exercise.steps.length &&
      slide.exercise.steps.every(
        (st, i) => Array.isArray(v[i]) && v[i].length === 1 && v[i][0] === st.correct
      ),
    solution: (slide) => slide.exercise.steps.map((st) => [st.correct]),
  },
  mark: {
    initial: () => [],
    isComplete: (_slide, v) => Array.isArray(v) && v.length > 0,
    check: (slide, v) => isMark(slide.exercise, v),
    solution: (slide) => [...slide.exercise.right],
    trace: (slide, v) => missesHit(slide.exercise.misses, missHit(slide.exercise, v)),
  },
  place: {
    initial: (slide) => new Array(slide.exercise.pins.length).fill(null),
    isComplete: (slide, v) => isPlaceComplete(slide.exercise, v),
    check: (slide, v) => isPlaced(slide.exercise, v),
    solution: (slide) => slide.exercise.pins.map((p) => p.text),
    trace: (slide, v) => missesHit(slide.exercise.misses, placeMissHit(slide.exercise, v)),
  },
  reach: {
    initial: (slide) => reachStart(slide.scene),
    isComplete: (_slide, v) => Boolean(v),
    check: (slide, v) => isReached(slide.exercise, v),
    solution: (slide) => reachSolution(slide.exercise),
    trace: (slide, v) => missesHit(slide.exercise.misses, reachMissHit(slide.exercise, v)),
  },
  essay: {
    self: true,
    initial: () => null,
    isComplete: (_slide, v) => ESSAY_GRADES.includes(v),
    check: (_slide, v) => v === 'got',
    recall: (_slide, v) => ESSAY_RECALL[v] ?? 'again',
  },
};
