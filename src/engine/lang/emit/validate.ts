import type { SlideStmt } from '../ast';
import { slideProse } from '@/engine/ir/lesson';
import type { LessonIR } from '@/engine/ir/lesson';
import { CompileError } from '../errors';
import { memoryRefs } from '@/engine/runtime/memory';
import { suggest, pStr } from './helpers';
import { emitSlide } from '../constructs/lesson/slide';

export const MAX_DETOUR_SLIDES = 3;

function refLine(source: string[], from: number, to: number, ref: { fn: string; name: string }) {
  const needles = [`${ref.fn}("${ref.name}"`, `${ref.fn}(\\"${ref.name}\\"`];
  for (let ln = from; ln <= Math.min(to, source.length); ln++) {
    if (needles.some((n) => source[ln - 1].includes(n))) return ln;
  }
  return from;
}

export function validateMemory(
  slides: ReturnType<typeof emitSlide>[],
  stmts: SlideStmt[],
  source: string[]
) {
  slides.forEach((s, i) => {
    const at = (ref: { fn: string; name: string }) =>
      refLine(source, stmts[i].ln, (stmts[i + 1]?.ln ?? Infinity) - 1, ref);
    const texts = [
      slideProse(s),
      s.exercise?.prompt ?? '',
      s.exercise?.explanation ?? '',
      s.exercise?.kind === 'essay' ? s.exercise.model : '',
      ...(s.goals ?? []).map((g) => g.prompt),
    ];
    for (const ref of texts.flatMap(memoryRefs)) {
      const earlier = slides.slice(0, i);
      if (ref.fn === 'answer') {
        const from = earlier.find((e) => e.id === ref.name);
        if (!from)
          throw new CompileError(
            `answer("${ref.name}") needs a slide before this one with that id${suggest(
              ref.name,
              earlier.map((e) => e.id)
            )}`,
            at(ref)
          );
        if (from.exercise?.kind !== 'quiz' && from.exercise?.kind !== 'numeric')
          throw new CompileError(
            `answer("${ref.name}") can only show a quiz or numeric answer`,
            at(ref)
          );
      } else {
        const kept = slides.slice(0, i + 1).flatMap((e) =>
          Object.entries(e.scene?.state ?? {})
            .filter(([, d]) => d.type === 'number' && (d as { keep?: boolean }).keep)
            .map(([n]) => n)
        );
        if (!kept.includes(ref.name))
          throw new CompileError(
            `recall("${ref.name}") needs a param ${ref.name} { keep } on this slide or an earlier one${suggest(ref.name, kept)}`,
            at(ref)
          );
      }
    }
  });
}

export function exerciseBranches(
  exercise: ReturnType<typeof emitSlide>['exercise'] | LessonIR['slides'][number]['exercise']
): { slide: string; retry?: boolean }[] {
  if (!exercise) return [];
  const out = exercise.onwrong ? [exercise.onwrong] : [];
  if (exercise.kind === 'quiz')
    for (const o of exercise.options) if (o.onwrong) out.push(o.onwrong);
  if (exercise.kind === 'numeric')
    for (const w of exercise.wrong ?? []) if (w.onwrong) out.push(w.onwrong);
  if (exercise.kind === 'name' || exercise.kind === 'configuration')
    for (const w of exercise.wrong ?? []) if (w.onwrong) out.push(w.onwrong);
  if (
    exercise.kind === 'match' ||
    exercise.kind === 'mark' ||
    exercise.kind === 'place' ||
    exercise.kind === 'reach'
  )
    for (const m of exercise.misses ?? []) if (m.onwrong) out.push(m.onwrong);
  if (exercise.kind === 'table')
    for (const cell of exercise.rows.flat())
      if ('blank' in cell) for (const w of cell.wrong ?? []) if (w.onwrong) out.push(w.onwrong);
  return out;
}

// the last check on purpose, so a lesson with a real mistake hears about that first
export function validateExerciseIds(slides: ReturnType<typeof emitSlide>[], stmts: SlideStmt[]) {
  slides.forEach((s, i) => {
    if (s.exercise && !pStr(stmts[i].props, 'id')) {
      throw new CompileError(
        `slide "${stmts[i].title}" needs an explicit id: because it has an exercise, and the answer, the attempts and the review card are all stored under that id`,
        stmts[i].ln
      );
    }
  });
}

export function validateSlideFlow(slides: ReturnType<typeof emitSlide>[], stmts: SlideStmt[]) {
  const byId = new Map<string, ReturnType<typeof emitSlide>>();
  slides.forEach((s, i) => {
    if (byId.has(s.id))
      throw new CompileError(
        `two slides share the id "${s.id}"; ids must be unique so progress and detours can find them`,
        stmts[i].ln
      );
    byId.set(s.id, s);
  });

  slides.forEach((s, i) => {
    for (const branch of exerciseBranches(s.exercise)) {
      const ln = stmts[i].ln;
      const target = byId.get(branch.slide);
      if (!target)
        throw new CompileError(
          `onwrong: "${branch.slide}" is not a slide in this lesson${suggest(branch.slide, byId.keys())}`,
          ln
        );
      if (target.id === s.id)
        throw new CompileError(`onwrong: "${branch.slide}" points at its own slide`, ln);
      if (!target.hidden)
        throw new CompileError(
          `onwrong: "${branch.slide}" needs hidden: true, or it would also show on the main path`,
          ln
        );
      if (exerciseBranches(target.exercise).length)
        throw new CompileError(
          `onwrong: "${branch.slide}" is itself a detour; detours can't chain`,
          ln
        );
    }
  });

  slides.forEach((s, i) => {
    const seen = [s.id];
    let at = s;
    while (at.then) {
      const ln = stmts[i].ln;
      const nextSlide = byId.get(at.then);
      if (!nextSlide)
        throw new CompileError(
          `then: "${at.then}" is not a slide in this lesson${suggest(at.then, byId.keys())}`,
          ln
        );
      if (!nextSlide.hidden)
        throw new CompileError(`then: "${at.then}" needs hidden: true, it is part of a detour`, ln);
      if (seen.includes(nextSlide.id))
        throw new CompileError(`then: "${at.then}" loops back on itself`, ln);
      seen.push(nextSlide.id);
      if (seen.length > MAX_DETOUR_SLIDES)
        throw new CompileError(
          `a detour can be at most ${MAX_DETOUR_SLIDES} slides long; this one runs ${seen.join(' -> ')}`,
          ln
        );
      at = nextSlide;
    }
  });

  if (slides.every((s) => s.hidden))
    throw new CompileError('a lesson needs at least one slide that is not hidden');
}

export function validateBank(slides: ReturnType<typeof emitSlide>[], stmts: SlideStmt[]) {
  slides.forEach((s, i) => {
    const ln = stmts[i].ln;
    if (s.hidden || exerciseBranches(s.exercise).length)
      throw new CompileError(
        `a bank has no detours, a wrong answer shows the worked solution in ! instead, so drop ${s.hidden ? 'hidden:' : 'onwrong:'} here`,
        ln
      );
    if (!s.exercise)
      throw new CompileError(
        'every slide in a bank is a question, so this one needs an exercise',
        ln
      );
    if (!(s.exercise.skill ?? s.skill))
      throw new CompileError(
        'a bank question needs a skill:, since mastery is what a bank is for',
        ln
      );
  });
}
