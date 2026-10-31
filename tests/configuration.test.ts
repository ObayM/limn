import { describe, it, expect } from 'vitest';
import { compileLesson } from '@/engine/lang';
import { lessonSchema } from '@/engine/ir/lesson';
import { wrongBranch } from '@/engine/runtime/flow';
import { gradeAnswer } from '@/lib/db/progressService';
import { exercises } from '../src/components/lesson/exercises';
import { tapBox, nextCell } from '@/engine/checks/configuration';

const lessonOf = (body: string) =>
  lessonSchema.parse(
    compileLesson(
      `lesson "L" {\n  slide "s" {\n    id: "s"\n${body}\n  }\n  slide "Back" {\n    id: "back"\n    hidden: true\n    > Remove the 4s electrons first.\n  }\n}`
    )
  );
const slideOf = (body: string) => lessonOf(body).slides[0];
const failing = (body: string) => () => lessonOf(body);
const reg = exercises.configuration as any;

const FE3 = `    configuration {
      ask "Fill the boxes for Fe3+."
      species: "Fe3+"
      wrong "4s:2 3d:11100" "The 4s electrons leave first."
      wrong "4s:0 3d:22100" "One arrow in every box before any pairs." -> "back" retry
    }`;

describe('configuration compile', () => {
  it('works the answer out from the species', () => {
    const ex = slideOf(FE3).exercise!;
    expect(ex).toMatchObject({
      kind: 'configuration',
      species: 'Fe3+',
      shells: ['4s', '3d'],
      core: 'Ar',
      answer: ['0', '11111'],
    });
  });

  it.each([
    ['Fe', ['2', '21111']],
    ['Cr', ['1', '11111']],
    ['Cu', ['1', '22222']],
    ['Mn7+', ['0', '00000']],
    ['Zn2+', ['0', '22222']],
  ])('%s', (species, answer) => {
    const ex = slideOf(`    configuration {\n      ask "Fill."\n      species: "${species}"\n    }`)
      .exercise as any;
    expect(ex.answer).toEqual(answer);
  });

  it('takes shells, with the core under them', () => {
    const ex = slideOf(
      `    configuration {\n      ask "Fill."\n      species: "O"\n      shells: "2p"\n    }`
    ).exercise as any;
    expect(ex).toMatchObject({ shells: ['2p'], answer: ['211'], core: 'He' });
  });

  it('merges a partial wrong pattern with the right answer', () => {
    const ex = slideOf(FE3).exercise as any;
    expect(ex.wrong.map((w: any) => w.cells)).toEqual([
      ['2', '11100'],
      ['0', '22100'],
    ]);
    expect(ex.wrong[1].onwrong).toEqual({ slide: 'back', retry: true });
    const partial = slideOf(
      `    configuration {\n      ask "Fill."\n      species: "Fe3+"\n      wrong "3d:12111" "Wrong box."\n    }`
    ).exercise as any;
    expect(partial.wrong[0].cells).toEqual(['0', '12111']);
  });

  it.each([
    ['no ask', '    configuration {\n      species: "Fe"\n    }', /needs an ask/],
    ['no species', '    configuration {\n      ask "x"\n    }', /needs species/],
    [
      'an unknown element',
      '    configuration {\n      ask "x"\n      species: "Xx"\n    }',
      /no element "Xx"/,
    ],
    [
      'too many electrons lost',
      '    configuration {\n      ask "x"\n      species: "H2+"\n    }',
      /cannot lose/,
    ],
    [
      'a bad subshell',
      '    configuration {\n      ask "x"\n      species: "Fe"\n      shells: "3f"\n    }',
      /not a subshell/,
    ],
    [
      'a wrong that is right',
      '    configuration {\n      ask "x"\n      species: "Fe3+"\n      wrong "3d:11111" "no"\n    }',
      /also the right answer/,
    ],
    [
      'a wrong twice',
      '    configuration {\n      ask "x"\n      species: "Fe3+"\n      wrong "3d:11100" "a"\n      wrong "3d:11100" "b"\n    }',
      /both mean/,
    ],
    [
      'a wrong with a bad box count',
      '    configuration {\n      ask "x"\n      species: "Fe3+"\n      wrong "3d:111" "a"\n    }',
      /5 boxes/,
    ],
    [
      'a wrong outside the drawn shells',
      '    configuration {\n      ask "x"\n      species: "Fe3+"\n      shells: "3d"\n      wrong "4s:2" "a"\n    }',
      /not one of the drawn/,
    ],
    [
      'an unknown line',
      '    configuration {\n      ask "x"\n      species: "Fe"\n      boxes: "3d:1"\n    }',
      /unexpected/,
    ],
    [
      'a detour to nowhere',
      '    configuration {\n      ask "x"\n      species: "Fe3+"\n      wrong "3d:11100" "a" -> "nowhere"\n    }',
      /nowhere/,
    ],
  ])('refuses %s', (_name, body, message) => {
    expect(failing(body)).toThrow(message);
  });

  it('takes a worked ladder and the usual lines', () => {
    const ex = slideOf(
      `    configuration {
      ask "Fill."
      species: "Fe3+"
      skill: "config"
      hint "Count first."
      worked {
        step "26 - 3 = 23" { why: "electrons" }
        step "[Ar]\\\\,4s^2\\\\,3d^6" { why: "the atom" }
        step "3d^5" { why: "the ion" }
      }
    }`
    ).exercise as any;
    expect(ex.stuck.steps).toHaveLength(3);
    expect(ex.hints).toEqual(['Count first.']);
    expect(ex.skill).toBe('config');
  });
});

describe('configuration registry', () => {
  const slide = slideOf(FE3);

  it('starts with every box empty', () => {
    expect(reg.initial(slide)).toEqual(['0', '00000']);
  });

  it('is complete once there is a value for every subshell', () => {
    expect(reg.isComplete(slide, ['0', '00000'])).toBe(true);
    expect(reg.isComplete(slide, ['0'])).toBe(false);
    expect(reg.isComplete(slide, null)).toBe(false);
  });

  it('takes exactly the book pattern', () => {
    expect(reg.check(slide, ['0', '11111'])).toBe(true);
    expect(reg.check(slide, reg.solution(slide))).toBe(true);
    expect(reg.check(slide, ['0', '11110'])).toBe(false);
    expect(reg.check(slide, ['0', '01111'])).toBe(false);
    expect(reg.check(slide, ['0', '11111', '1'])).toBe(false);
    expect(reg.check(slide, 'x')).toBe(false);
  });

  it('calls a Hund violation wrong', () => {
    const fe = slideOf('    configuration {\n      ask "x"\n      species: "Fe"\n    }');
    expect(reg.check(fe, ['2', '21111'])).toBe(true);
    expect(reg.check(fe, ['2', '22110'])).toBe(false);
    expect(reg.check(fe, ['2', '12111'])).toBe(false);
    expect(reg.check(fe, ['2', '1111d'])).toBe(false);
  });

  it('accepts an empty answer for an ion with nothing left', () => {
    const mn = slideOf('    configuration {\n      ask "x"\n      species: "Mn7+"\n    }');
    expect(reg.check(mn, reg.initial(mn))).toBe(true);
  });

  it('traces which classic mistake was made', () => {
    expect(reg.trace(slide, ['2', '11100'])).toEqual({ wrong: 0 });
    expect(reg.trace(slide, ['0', '22100'])).toEqual({ wrong: 1 });
    expect(reg.trace(slide, ['0', '00000'])).toEqual({});
  });

  it('sends a classic mistake to its detour', () => {
    const lesson = lessonOf(FE3);
    const slideOfLesson = lesson.slides[0];
    expect(wrongBranch(slideOfLesson, ['0', '22100'])).toMatchObject({ slideId: 'back' });
    expect(wrongBranch(slideOfLesson, ['2', '11100'])).toBeNull();
  });

  it('cycles a box empty, up, pair, empty', () => {
    expect(['0', '1', '2'].map(nextCell)).toEqual(['1', '2', '0']);
    expect(nextCell('d')).toBe('0');
    expect(tapBox(['0', '00000'], 1, 2)).toEqual(['0', '00100']);
    expect(tapBox(['0', '00200'], 1, 2)).toEqual(['0', '00000']);
  });
});

describe('the server grader', () => {
  const slide = slideOf(FE3);

  it('re-derives the verdict from the stored exercise', () => {
    expect(gradeAnswer(slide, ['0', '11111'])).toBe(true);
    expect(gradeAnswer(slide, ['2', '11100'])).toBe(false);
    expect(gradeAnswer(slide, 'right')).toBe(false);
    expect(gradeAnswer(slide, undefined)).toBe(false);
  });
});
