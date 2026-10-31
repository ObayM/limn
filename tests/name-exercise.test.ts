import { describe, it, expect } from 'vitest';
import { compileLesson } from '@/engine/lang';
import { lessonSchema } from '@/engine/ir/lesson';
import { nameOf } from '@/engine/chem/naming';
import { wrongBranch } from '@/engine/runtime/flow';
import { gradeAnswer } from '@/lib/db/progressService';
import { exercises } from '../src/components/lesson/exercises';

const lessonOf = (body: string) =>
  lessonSchema.parse(
    compileLesson(
      `lesson "L" {\n  slide "s" {\n    id: "s"\n${body}\n  }\n  slide "Back" {\n    id: "back"\n    hidden: true\n    > Find the longest chain.\n  }\n}`
    )
  );
const slideOf = (body: string) => lessonOf(body).slides[0];
const failing = (body: string) => () => lessonOf(body);

const BASIC = `    name {
      ask "Name this alkane."
      molecule: "CC(C)CC"
      wrong "3-methylbutane" "Number from the end nearest the branch."
      wrong "pentane" "That is the straight chain." -> "back" retry
      accept: ["isopentane"]
    }`;

describe('name exercise compile', () => {
  it('takes the right name from nameOf', () => {
    const ex = slideOf(BASIC).exercise!;
    expect(ex).toMatchObject({
      kind: 'name',
      molecule: 'CC(C)CC',
      view: 'condensed',
      lang: 'en',
      answers: [nameOf('CC(C)CC', 'en'), 'isopentane'],
    });
    expect(nameOf('CC(C)CC', 'en')).toBe('2-methylbutane');
  });

  it('works in Arabic when the ask is Arabic', () => {
    const ex = slideOf(
      `    name {\n      ask "سمّ هذا المركب"\n      molecule: "CC(C)CC"\n    }`
    ).exercise!;
    expect(ex).toMatchObject({ lang: 'ar', answers: [nameOf('CC(C)CC', 'ar')] });
  });

  it('keeps wrong notes and detours', () => {
    const ex = slideOf(BASIC).exercise as any;
    expect(ex.wrong[1]).toEqual({
      name: 'pentane',
      why: 'That is the straight chain.',
      onwrong: { slide: 'back', retry: true },
    });
  });

  it('refuses an answer that disagrees with the name', () => {
    expect(
      failing(
        `    name {\n      ask "q"\n      molecule: "CC(C)CC"\n      answer: "pentane"\n    }`
      )
    ).toThrow(/disagrees/);
  });

  it('accepts an answer that agrees after folding', () => {
    expect(
      slideOf(
        `    name {\n      ask "q"\n      molecule: "CC(C)CC"\n      answer: "2 Methyl Butane"\n    }`
      ).exercise
    ).toMatchObject({ answers: ['2-methylbutane'] });
  });

  it('needs an answer when it cannot name the molecule', () => {
    expect(failing(`    name {\n      ask "q"\n      molecule: "CS"\n    }`)).toThrow(/answer:/);
    expect(
      slideOf(
        `    name {\n      ask "q"\n      molecule: "CS"\n      answer: "methanethiol"\n    }`
      ).exercise
    ).toMatchObject({ answers: ['methanethiol'] });
  });

  it('points at a bad SMILES', () => {
    expect(failing(`    name {\n      ask "q"\n      molecule: "CC(C"\n    }`)).toThrow(
      /SMILES column/
    );
  });

  it('refuses a wrong name that is right, or twice', () => {
    expect(
      failing(
        `    name {\n      ask "q"\n      molecule: "CC(C)CC"\n      wrong "2 methyl butane" "no"\n    }`
      )
    ).toThrow(/also a right answer/);
    expect(
      failing(
        `    name {\n      ask "q"\n      molecule: "CC(C)CC"\n      wrong "x" "a"\n      wrong "X" "b"\n    }`
      )
    ).toThrow(/both mean/);
  });

  it('needs ask and molecule, and rejects unknown lines', () => {
    expect(failing(`    name {\n      molecule: "CC"\n    }`)).toThrow(/ask/);
    expect(failing(`    name {\n      ask "q"\n    }`)).toThrow(/molecule/);
    expect(
      failing(`    name {\n      ask "q"\n      molecule: "CC"\n      bogus: 1\n    }`)
    ).toThrow(/unexpected/);
  });

  it('refuses a detour that does not exist', () => {
    expect(
      failing(
        `    name {\n      ask "q"\n      molecule: "CC(C)CC"\n      wrong "x" "y" -> "nope"\n    }`
      )
    ).toThrow();
  });
});

describe('name exercise grading', () => {
  const slide = slideOf(BASIC);
  const reg = exercises.name as any;

  it('folds spelling', () => {
    for (const v of [
      '2-methylbutane',
      '2-Methylbutane',
      ' 2 methyl butane ',
      '٢-methylbutane',
      'isopentane',
    ])
      expect(reg.check(slide, v)).toBe(true);
  });

  it('rejects wrong names, empty and non-strings', () => {
    for (const v of ['pentane', '3-methylbutane', '', '  ', null, 2])
      expect(reg.check(slide, v)).toBe(false);
    expect(reg.isComplete(slide, '')).toBe(false);
    expect(reg.isComplete(slide, 'x')).toBe(true);
  });

  it('gives a solution that passes', () => {
    expect(reg.check(slide, reg.solution(slide))).toBe(true);
  });

  it('traces the wrong note a name hit', () => {
    expect(reg.trace(slide, '3 Methylbutane')).toEqual({ wrong: 0 });
    expect(reg.trace(slide, 'zzz')).toEqual({});
  });

  it('is graded by the server path from the published slide', () => {
    expect(gradeAnswer(slide, '2-methylbutane')).toBe(true);
    expect(gradeAnswer(slide, 'pentane')).toBe(false);
  });

  it('sends a wrong name to its detour, else the exercise one', () => {
    expect(wrongBranch(slide, 'Pentane')).toEqual({ slideId: 'back', retry: true });
    expect(wrongBranch(slide, '3-methylbutane')).toBeNull();
  });

  it('checks an Arabic name with Arabic-Indic digits', () => {
    const ar = slideOf(`    name {\n      ask "سمّ"\n      molecule: "CC(C)CC"\n    }`);
    const name = nameOf('CC(C)CC', 'ar')!;
    expect(reg.check(ar, name)).toBe(true);
    expect(reg.check(ar, name.replace(/2/g, '٢'))).toBe(true);
  });
});
