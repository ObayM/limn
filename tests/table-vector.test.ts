import { describe, it, expect } from 'vitest';
import { compileLesson } from '@/engine/lang';
import { lessonSchema } from '@/engine/ir/lesson';
import { wrongBranch } from '@/engine/runtime/flow';
import { exercises } from '../src/components/lesson/exercises';

const lessonOf = (body: string, extra = '') =>
  lessonSchema.parse(
    compileLesson(`lesson "L" {
  slide "s" {
    id: "s"
    table {
      ask "Find the vector."
${body}
    }
  }
${extra}}`)
  );

const vectorOf = (body: string, extra = '') => lessonOf(body, extra).slides[0];

describe('a vector answer', () => {
  it('compiles vector: to a one-row table in tuple form', () => {
    const ex = vectorOf('      vector: blank(2), blank(-2), blank(1)').exercise!;
    expect(ex.kind === 'table' && ex.vector).toBe('tuple');
    if (ex.kind !== 'table') return;
    expect(ex.rows).toEqual([
      [
        { blank: true, answer: 2 },
        { blank: true, answer: -2 },
        { blank: true, answer: 1 },
      ],
    ]);
    expect(ex.header).toBeUndefined();
  });

  it('compiles vector ijk: with given components and blank wrong lines', () => {
    const slide = vectorOf(
      '      vector ijk: -15, blank(-7) { wrong 7 "Mind the minus." -> "d" retry }, blank(-9)',
      '  slide "d" {\n    id: "d"\n    hidden: true\n    > help\n  }\n'
    );
    const ex = slide.exercise!;
    expect(ex.kind === 'table' && ex.vector).toBe('ijk');
    expect(ex.kind === 'table' && ex.rows[0][0]).toEqual({ value: -15 });
    expect(wrongBranch(slide, ['7', '-9'])).toEqual({ slideId: 'd', retry: true });
  });

  it('accepts a two component vector both ways', () => {
    expect(vectorOf('      vector: blank(3), blank(4)').exercise!.kind).toBe('table');
    expect(vectorOf('      vector ijk: blank(3), blank(4)').exercise!.kind).toBe('table');
  });

  it('leaves a plain table without a vector mode', () => {
    const ex = vectorOf('      row: 1, blank(2)').exercise!;
    expect(ex.kind === 'table' && 'vector' in ex).toBe(false);
  });
});

describe('vector validation', () => {
  const bad = (body: string) => () => vectorOf(body);

  it('is one vector, so no row:, header:, rows: or second vector:', () => {
    expect(bad('      vector: blank(1), blank(2)\n      row: 1, blank(2)')).toThrow(
      /a vector answer is one vector:/
    );
    expect(bad('      vector: blank(1), blank(2)\n      vector: blank(1), blank(2)')).toThrow(
      /a vector answer is one vector:/
    );
    expect(bad('      header: ["x", "y"]\n      vector: blank(1), blank(2)')).toThrow(
      /a vector answer is one vector:/
    );
    expect(bad('      rows: ["A"]\n      vector: blank(1), blank(2)')).toThrow(
      /a vector answer is one vector:/
    );
  });

  it('needs at least two components', () => {
    expect(bad('      vector: blank(1)')).toThrow(/at least two components/);
  });

  it('writes ijk only for two or three components', () => {
    expect(bad('      vector ijk: blank(1), blank(2), blank(3), blank(4)')).toThrow(
      /vector ijk: takes two or three components/
    );
  });

  it('still needs a blank', () => {
    expect(bad('      vector: 1, 2, 3')).toThrow(/at least one blank/);
  });
});

describe('exercises.table on a vector', () => {
  const slide = vectorOf(
    '      vector: blank(2/3), blank(-1/3), blank(-2/3)\n      tolerance: 0.01'
  );

  it('is complete only once every component is a number', () => {
    expect(exercises.table.initial(slide)).toEqual(['', '', '']);
    expect(exercises.table.isComplete(slide, ['0.67', '-0.33', ''])).toBe(false);
    expect(exercises.table.isComplete(slide, ['0.67', '-0.33', 'x'])).toBe(false);
    expect(exercises.table.isComplete(slide, ['0.67', '-0.33', '-0.67'])).toBe(true);
  });

  it('grades each component within tolerance, right only when all are', () => {
    expect(exercises.table.check(slide, ['0.67', '-0.33', '-0.67'])).toBe(true);
    expect(exercises.table.check(slide, ['2/3', '−1/3', '-0.666'])).toBe(true);
    expect(exercises.table.check(slide, ['0.67', '0.33', '-0.67'])).toBe(false);
    expect(exercises.table.check(slide, ['0.67', '-0.33'])).toBe(false);
  });

  it('has a solution that passes its own check', () => {
    expect(exercises.table.check(slide, exercises.table.solution(slide))).toBe(true);
  });
});
