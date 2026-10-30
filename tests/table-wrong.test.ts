import { describe, it, expect } from 'vitest';
import { compileLesson } from '@/engine/lang';
import { lessonSchema } from '@/engine/ir/lesson';
import { initialFlow, next, stageBranch, wrongBranch } from '@/engine/runtime/flow';
import { exercises } from '../src/components/lesson/exercises';

const hidden = (id: string) =>
  `  slide "${id}" {\n    id: "${id}"\n    hidden: true\n    > help\n  }`;

const SRC = `lesson "L" {
  slide "Cross" {
    id: "cross"
    table {
      ask "Finish the cross product."
      header: ["i", "j", "k"]
      row: -15, blank(-7) { wrong 7 "The j term has a minus outside." -> "d-middle" retry }, blank(-9) {
        wrong 9 "Main diagonal first." -> "d-diag"
        wrong 3 "Times, not plus."
      }
      row: 1, blank(2) { wrong 1 "That's the given one." }, blank(4)
      onwrong: "d-general" retry
    }
  }
${hidden('d-middle')}
${hidden('d-diag')}
${hidden('d-general')}
}`;

const lesson = lessonSchema.parse(compileLesson(SRC));
const [cross] = lesson.slides;

describe('a wrong line on a table blank', () => {
  it('compiles onto its own blank with its why and detour', () => {
    const ex = cross.exercise!;
    expect(ex.kind).toBe('table');
    if (ex.kind !== 'table') return;
    expect(ex.rows[0]).toEqual([
      { value: -15 },
      {
        blank: true,
        answer: -7,
        wrong: [
          {
            value: 7,
            why: 'The j term has a minus outside.',
            onwrong: { slide: 'd-middle', retry: true },
          },
        ],
      },
      {
        blank: true,
        answer: -9,
        wrong: [
          { value: 9, why: 'Main diagonal first.', onwrong: { slide: 'd-diag' } },
          { value: 3, why: 'Times, not plus.' },
        ],
      },
    ]);
    expect(ex.rows[1][2]).toEqual({ blank: true, answer: 4 });
  });

  it('routes each blank to its own detour, falling back to onwrong:', () => {
    expect(wrongBranch(cross, ['7', '-9', '2', '4'])).toEqual({
      slideId: 'd-middle',
      retry: true,
    });
    expect(wrongBranch(cross, ['-7', '9', '2', '4'])).toEqual({ slideId: 'd-diag', retry: false });
    expect(wrongBranch(cross, ['-7', '3', '2', '4'])?.slideId).toBe('d-general');
    expect(wrongBranch(cross, ['5', '5', '5', '5'])?.slideId).toBe('d-general');
  });

  it('takes the first blank in reading order that has a detour for what was typed', () => {
    expect(wrongBranch(cross, ['7', '9', '2', '4'])?.slideId).toBe('d-middle');
    expect(wrongBranch(cross, ['-7', '9', '1', '4'])?.slideId).toBe('d-diag');
    expect(wrongBranch(cross, ['5', '9', '1', '4'])?.slideId).toBe('d-diag');
  });

  it('fires each detour once, but another blank can still send its own', () => {
    const slides = lesson.slides;
    let f = stageBranch(slides, initialFlow(0), false, ['7', '-9', '2', '4']);
    expect(f.pending?.slideId).toBe('d-middle');
    f = next(slides, f).state;
    f = next(slides, f).state;
    expect(f.detour).toBeNull();
    expect(stageBranch(slides, f, false, ['7', '-9', '2', '4']).pending).toBeNull();
    expect(stageBranch(slides, f, false, ['-7', '9', '2', '4']).pending?.slideId).toBe('d-diag');
  });

  it('still grades a wrong value as just wrong', () => {
    expect(exercises.table.check(cross, ['7', '-9', '2', '4'])).toBe(false);
    expect(exercises.table.check(cross, ['-7', '-9', '2', '4'])).toBe(true);
  });

  it('traces which blank hit which line, by index only', () => {
    expect(exercises.table.trace(cross, ['7', '3', '2', '4'])).toEqual({ wrong: '0:0,1:1' });
    expect(exercises.table.trace(cross, ['-7', '-9', '1', '4'])).toEqual({ wrong: '2:0' });
    expect(exercises.table.trace(cross, ['-7', '-9', '2', '4'])).toEqual({});
    expect(exercises.table.trace(cross, null)).toEqual({});
  });

  it('matches within the table tolerance', () => {
    const tolerant = lessonSchema.parse(
      compileLesson(`lesson "L" {
  slide "s" {
    id: "s"
    table {
      ask "q"
      row: blank(0.67) { wrong -0.67 "Keep the sign." -> "d" }
      tolerance: 0.01
    }
  }
${hidden('d')}
}`)
    ).slides[0];
    expect(wrongBranch(tolerant, ['-0.666'])?.slideId).toBe('d');
    expect(wrongBranch(tolerant, ['-0.6'])).toBeNull();
  });
});

describe('validation of a blank wrong line', () => {
  const bad =
    (cells: string, extra = '') =>
    () =>
      compileLesson(`lesson "L" {
  slide "s" {
    id: "s"
    table {
      ask "q"
      row: ${cells}
${extra}    }
  }
${hidden('h')}
  slide "main" {
    id: "main"
    > on the path
  }
}`);

  it('refuses a wrong value that is also right', () => {
    expect(bad('1, blank(2) { wrong 2 "no" }')).toThrow(/wrong 2 is also a right answer/);
    expect(bad('1, blank(2) { wrong 2.05 "no" }', '      tolerance: 0.1\n')).toThrow(
      /wrong 2.05 is also a right answer/
    );
  });

  it('refuses a wrong line with nothing to say', () => {
    expect(bad('1, blank(2) { wrong 3 }')).toThrow(/needs a "why" or a -> "detour-id"/);
  });

  it('refuses wrong lines on a given cell', () => {
    expect(bad('1 { wrong 3 "no" }, blank(2)')).toThrow(/only a blank\(\.\.\.\) cell/);
  });

  it('refuses wrong expr, since a blank only takes a number', () => {
    expect(bad('1, blank(2) { wrong expr "2h" "no" }')).toThrow(/wrong expr/);
  });

  it('refuses anything but wrong lines in the braces', () => {
    expect(bad('1, blank(2) { hint "no" }')).toThrow(/only wrong lines/);
  });

  it('checks the detour like any other', () => {
    expect(bad('1, blank(2) { wrong 3 -> "nope" }')).toThrow(/"nope" is not a slide/);
    expect(bad('1, blank(2) { wrong 3 -> "main" }')).toThrow(/needs hidden: true/);
  });

  it('refuses a detour that is itself a detour', () => {
    expect(() =>
      compileLesson(`lesson "L" {
  slide "s" {
    id: "s"
    table {
      ask "q"
      row: 1, blank(2) { wrong 3 -> "h" }
    }
  }
  slide "h" {
    id: "h"
    hidden: true
    table {
      ask "q"
      row: 1, blank(2) { wrong 3 -> "h2" }
    }
  }
${hidden('h2')}
}`)
    ).toThrow(/is itself a detour; detours can't chain/);
  });
});
