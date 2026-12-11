import { describe, it, expect } from 'vitest';
import { compileLesson } from '@/engine/lang';
import { lessonSchema } from '@/engine/ir/lesson';
import { wrongBranch } from '@/engine/runtime/flow';
import { exercises } from '../src/components/lesson/exercises';
import { isMark, markScore, markWhys, toggleUnit, unitResult } from '@/engine/checks/mark';

const lessonOf = (body: string) =>
  lessonSchema.parse(
    compileLesson(
      `lesson "L" {\n  slide "s" {\n    id: "s"\n${body}\n  }\n  slide "Back" {\n    id: "back"\n    hidden: true\n    > Normal values first.\n  }\n}`
    )
  );
const exOf = (body: string) => lessonOf(body).slides[0].exercise as any;
const mark = (...lines: string[]) =>
  `    mark {\n      ask "Tap."\n${lines.map((l) => `      ${l}`).join('\n')}\n    }`;
const fails = (body: string) => () => lessonOf(body);
const unitTexts = (ex: any) =>
  ex.lines
    .flat()
    .filter((s: any) => s.unit !== undefined)
    .map((s: any) => s.text);

const CASE = `    mark {
      ask "Tap every finding that needs action now."
      > BP [[88/50]], pulse [[124]], temperature 37.2 °C.
      > Fundus [[soft, 2 cm above the umbilicus]], lochia normal.
      > She says she feels fine. She asks for her baby.
      miss "37.2 °C" "37.2 °C is normal in the first day after birth." -> "back" retry
      hint "Which point to blood loss?"
      ! "Low BP, fast pulse, soft high fundus."
    }`;

describe('mark compile', () => {
  it('splits the passage into tappable words with punctuation riding along', () => {
    const ex = exOf(CASE);
    expect(ex.kind).toBe('mark');
    expect(ex.by).toBe('word');
    expect(ex.lines[0]).toEqual([
      { text: 'BP', unit: 0 },
      { text: ' ' },
      { text: '88/50', unit: 1 },
      { text: ', ' },
      { text: 'pulse', unit: 2 },
      { text: ' ' },
      { text: '124', unit: 3 },
      { text: ', ' },
      { text: 'temperature', unit: 4 },
      { text: ' ' },
      { text: '37.2', unit: 5 },
      { text: ' ' },
      { text: '°C', unit: 6 },
      { text: '.' },
    ]);
    expect(ex.right).toEqual([1, 3, 8]);
    expect(unitTexts(ex)[8]).toBe('soft, 2 cm above the umbilicus');
  });

  it('turns a two-word miss into both of its words', () => {
    const ex = exOf(CASE);
    expect(ex.misses).toEqual([
      {
        units: [5, 6],
        why: '37.2 °C is normal in the first day after birth.',
        onwrong: { slide: 'back', retry: true },
      },
    ]);
  });

  it('leaves a lone dollar sign as a plain character', () => {
    expect(unitTexts(exOf(mark('> it costs $5 and [[more]] than that')))).toContain('$5');
  });

  it('keeps math whole and tappable', () => {
    const ex = exOf(mark('> The roots of $x^2 - 4 = 0$ are [[$x = 2$]] and $x = -2$.'));
    expect(unitTexts(ex)).toContain('$x^2 - 4 = 0$');
    expect(unitTexts(ex)).toContain('$x = 2$');
    expect(unitTexts(ex)).toContain('$x = -2$');
  });

  it('reads an arabic passage, its comma riding along', () => {
    const ex = exOf(mark('> [[ذهبَ]] الطالبُ إلى المدرسةِ، ثم [[عادَ]] إلى البيتِ مساءً.'));
    expect(unitTexts(ex)).toEqual([
      'ذهبَ',
      'الطالبُ',
      'إلى',
      'المدرسةِ',
      'ثم',
      'عادَ',
      'إلى',
      'البيتِ',
      'مساءً',
    ]);
    expect(ex.lines[0]).toContainEqual({ text: '، ' });
    expect(ex.right).toEqual([0, 5]);
  });

  it('makes each line one tap with by: line and keeps the indent outside it', () => {
    const ex = exOf(
      mark(
        'by: line',
        '> def total(xs):',
        '>     s = 0',
        '>     for x in xs:',
        '>     [[    s = x]]',
        '>     return s'
      )
    );
    expect(ex.by).toBe('line');
    expect(ex.right).toEqual([3]);
    expect(ex.lines[3]).toEqual([{ text: '        ' }, { text: 's = x', unit: 3 }]);
    expect(ex.lines[1]).toEqual([{ text: '    ' }, { text: 's = 0', unit: 1 }]);
  });

  it('leaves code alone in by: line, dunders and all', () => {
    const ex = exOf(
      mark(
        'by: line',
        '> class A:',
        '>     def __init__(self, **kw):',
        '>         [[self.x = a == b == c]]',
        '>     pass'
      )
    );
    expect(ex.right).toEqual([2]);
  });

  it('finds a by: line miss by part of the line', () => {
    const ex = exOf(
      mark(
        'by: line',
        '> $2x + 3 = 11$',
        '> [[$2x = 14$]]',
        '> $x = 7$',
        'miss "x = 7" "That follows the slip above."'
      )
    );
    expect(ex.misses[0].units).toEqual([2]);
  });
});

describe('mark compile errors', () => {
  it.each([
    ['no ask', '    mark {\n      > a [[b]] c d\n    }', /mark needs an ask/],
    ['no passage', mark(), /passage as > lines/],
    ['passage in the ask', '    mark {\n      ask "Tap: the [[cat]] sat"\n    }', /not inside it/],
    ['nothing marked', mark('> the cat sat on the mat'), /None are marked/],
    [
      'bold for a mark',
      mark('> the **cat** sat on [[the]] mat'),
      /\*\*cat\*\* is markdown emphasis.*\[\[cat\]\]/,
    ],
    ['italic for a mark', mark('> the *cat* sat on the mat'), /\*cat\* is markdown emphasis/],
    [
      'one bracket',
      mark('> the [cat] sat on the mat'),
      /nothing is marked. \[cat\] is not a mark.*\[\[cat\]\]/,
    ],
    [
      'no line marked',
      mark('by: line', '> a = b[0]', '> c = d'),
      /no line is marked. With by: line, wrap the whole right line/,
    ],
    ['curly brackets', mark('> the {{cat}} sat on the mat'), /\{\{cat\}\} is not a mark/],
    ['everything marked', mark('> [[the]] [[cat]] [[sat]] on'), /3 of 4 words are marked/],
    ['all of a line marked', mark('by: line', '> [[a]]', '> [[b]]'), /2 of 2 lines are marked/],
    ['one thing to tap', mark('> [[cat]]'), /at least two things/],
    ['open mark', mark('> the [[cat sat', '> on]] the mat'), /never closed on this line/],
    ['nested marks', mark('> the [[cat [[sat]] on]] mat'), /cannot nest/],
    ['stray close', mark('> the cat]] sat [[on]] the mat'), /never opened/],
    ['empty mark', mark('> the [[ ]] cat sat'), /mark is empty/],
    ['mark inside math', mark('> so $[[x]]^2$ is the square of the mat'), /cannot start inside \$/],
    [
      'partial line mark',
      mark('by: line', '> x = [[3]]', '> y = 4', '> z = 5'),
      /wraps the whole line/,
    ],
    ['bad by', mark('by: words', '> the [[cat]] sat on'), /by: takes word or line, not "words"/],
    ['answer line', mark('> the cat sat on the mat', 'answer: "cat"'), /no answer line.*\[\[/],
    ['unknown line', mark('> the [[cat]] sat', 'passage: "x"'), /unexpected "passage" in mark/],
    ['miss with no why', mark('> the [[cat]] sat on', 'miss "sat"'), /needs a "why"/],
    [
      'miss not in passage',
      mark('> the [[cat]] sat on the mat', 'miss "sit" "no"'),
      /did you mean "sat"/,
    ],
    [
      'miss on a mark',
      mark('> the [[cat]] sat on the mat', 'miss "cat" "no"'),
      /"cat" is marked as right/,
    ],
    [
      'miss inside a mark',
      mark('> the [[black cat]] sat on the mat', 'miss "cat" "no"'),
      /inside the mark \[\[black cat\]\]/,
    ],
    [
      'miss part of a word',
      mark('> the [[cat]] sat on the matter', 'miss "matt" "no"'),
      /only part of "matter"/,
    ],
    [
      'miss twice',
      mark('> the [[cat]] sat on the mat', 'miss "sat" "a"', 'miss "sat" "b"'),
      /both name "sat"/,
    ],
    [
      'miss on two lines',
      mark('by: line', '> x = 1', '> [[y = 2]]', '> x = 3', 'miss "x =" "no"'),
      /lines 1 and 3 both contain it/,
    ],
  ])('%s', (_name, body, message) => {
    expect(fails(body)).toThrow(message);
  });

  it('refuses a passage too long for a phone', () => {
    const long = Array.from({ length: 160 }, (_, i) => `w${i}`).join(' ');
    expect(fails(mark(`> [[a]] ${long}`))).toThrow(/161 words.*about 120/);
  });

  it('points at the line and column of a broken mark', () => {
    expect(fails(mark('> the cat', '> sits [[on the mat'))).toThrow(
      /line 7:14: \[\[ is never closed/
    );
  });
});

describe('mark checking', () => {
  const slide = lessonOf(CASE).slides[0];
  const ex = slide.exercise as any;
  const reg = exercises.mark as any;

  it('is right only when the taps are exactly the marked words', () => {
    expect(reg.check(slide, [1, 3, 8])).toBe(true);
    expect(reg.check(slide, [8, 3, 1])).toBe(true);
    expect(reg.check(slide, [1, 3])).toBe(false);
    expect(reg.check(slide, [1, 3, 8, 5])).toBe(false);
    expect(reg.check(slide, reg.solution(slide))).toBe(true);
    expect(isMark(ex, 'nope')).toBe(false);
  });

  it('needs at least one tap to be complete', () => {
    expect(reg.isComplete(slide, reg.initial(slide))).toBe(false);
    expect(reg.isComplete(slide, [0])).toBe(true);
  });

  it('toggles a tap on and off, kept in reading order', () => {
    expect(toggleUnit([3], 1)).toEqual([1, 3]);
    expect(toggleUnit([1, 3], 1)).toEqual([3]);
  });

  it('gives a result per word and a partial score', () => {
    const v = [1, 5];
    expect(unitResult(ex, v, 1)).toBe('right');
    expect(unitResult(ex, v, 5)).toBe('wrong');
    expect(unitResult(ex, v, 3)).toBe('missed');
    expect(unitResult(ex, v, 0)).toBe(null);
    expect(markScore(ex, v)).toEqual({ found: 1, total: 3, extra: 1 });
  });

  it('shows the why of a tapped miss and follows its detour', () => {
    expect(markWhys(ex, [1, 6])).toEqual(['37.2 °C is normal in the first day after birth.']);
    expect(markWhys(ex, [1])).toEqual([]);
    expect(reg.trace(slide, [6])).toEqual({ miss: '0' });
    expect(wrongBranch(slide, [6])).toEqual({ slideId: 'back', retry: true });
    expect(wrongBranch(slide, [1])).toBe(null);
  });
});
