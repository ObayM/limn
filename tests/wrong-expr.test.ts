import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, it, expect } from 'vitest';
import { compileLesson } from '@/engine/lang';
import { lessonSchema } from '@/engine/ir/lesson';
import { wrongBranch } from '@/engine/runtime/flow';
import { parseTypedExpr, sameExpr, leftoverExpr } from '@/engine/checks/expression';
import { exercises } from '@/components/lesson/exercises';

const lessonOf = (numeric: string) =>
  compileLesson(`lesson "L" {
  slide "Finish" {
    id: "finish"
    numeric {
      ask "What's f'(3)?"
${numeric}
    }
  }
  slide "Zero" {
    id: "d-zero"
    hidden: true
    > h is heading for 0.
  }
}`);

const SRC = `      answer: 6
      wrong 7 "That's a gap of 1." -> "d-zero" retry
      wrong expr "6 + h" "There's still an h in it." -> "d-zero" retry
      wrong expr "h^2" "That's the top on its own."`;

const slide = lessonSchema.parse(lessonOf(SRC)).slides[0];
const numeric = exercises.numeric;

const typed = (text: string) => {
  const e = parseTypedExpr(text);
  if (!e) throw new Error(`could not read ${text}`);
  return e;
};

describe('wrong expr in a numeric', () => {
  it('compiles to an expression next to the number lines, in source order', () => {
    const ex = slide.exercise!;
    if (ex.kind !== 'numeric') throw new Error('not numeric');
    expect(ex.wrong).toEqual([
      { value: 7, why: "That's a gap of 1.", onwrong: { slide: 'd-zero', retry: true } },
      {
        expr: {
          k: 'bin',
          op: '+',
          l: { k: 'num', v: 6 },
          r: { k: 'id', name: 'h' },
        },
        why: "There's still an h in it.",
        onwrong: { slide: 'd-zero', retry: true },
      },
      {
        expr: { k: 'bin', op: '^', l: { k: 'id', name: 'h' }, r: { k: 'num', v: 2 } },
        why: "That's the top on its own.",
      },
    ]);
  });

  it('works under vary too, as long as it keeps off the vary names', () => {
    const ir = lessonSchema.parse(
      lessonOf(`      vary a in [2, 3]
      answer: 2 * a
      wrong expr "2 + h" -> "d-zero"`)
    );
    expect(wrongBranch(ir.slides[0], 'h + 2')?.slideId).toBe('d-zero');
    expect(() =>
      lessonOf(`      vary a in [2, 3]
      answer: 2 * a
      wrong expr "2a + h" -> "d-zero"`)
    ).toThrow(/vary/);
  });
});

describe('wrong expr compile errors', () => {
  it('refuses something a student could not type', () => {
    expect(() => lessonOf(`      answer: 6\n      wrong expr "6 +" "no"`)).toThrow(
      /wrong expr "6 \+"/
    );
    expect(() => lessonOf(`      answer: 6\n      wrong expr "(6 + h" "no"`)).toThrow(/wrong expr/);
  });

  it('refuses an expression with no letter in it', () => {
    expect(() => lessonOf(`      answer: 6\n      wrong expr "3 + 4" "no"`)).toThrow(/no letter/);
  });

  it('refuses a detour that is not a slide', () => {
    expect(() => lessonOf(`      answer: 6\n      wrong expr "6 + h" -> "d-nowhere"`)).toThrow(
      /"d-nowhere" is not a slide in this lesson/
    );
  });

  it('still needs a why or a detour', () => {
    expect(() => lessonOf(`      answer: 6\n      wrong expr "6 + h"`)).toThrow(
      /needs a "why" or a -> "detour-id"/
    );
  });
});

describe('matching a typed expression', () => {
  it('reads what a student types, with implicit times and unicode signs', () => {
    expect(sameExpr(typed('2h'), typed('2*h'))).toBe(true);
    expect(sameExpr(typed('h²'), typed('h^2'))).toBe(true);
    expect(sameExpr(typed('6 − h'), typed('6-h'))).toBe(true);
    expect(sameExpr(typed('2(h + 1)'), typed('2h + 2'))).toBe(true);
    expect(sameExpr(typed('-h^2'), typed('-(h^2)'))).toBe(true);
  });

  it('matches by value, not by spelling', () => {
    for (const text of ['6 + h', '6+h', 'h+6', 'h + 6', '(12+2h)/2', '(6h + h^2)/h'])
      expect(sameExpr(typed(text), typed('6 + h'))).toBe(true);
    expect(sameExpr(typed('6 + 2h'), typed('6 + h'))).toBe(false);
    expect(sameExpr(typed('6 + x'), typed('6 + h'))).toBe(false);
    expect(sameExpr(typed('6h'), typed('6 + h'))).toBe(false);
  });

  it('sends each spelling of 6 + h to its detour', () => {
    for (const text of ['6 + h', 'h+6', '(12+2h)/2'])
      expect(wrongBranch(slide, text)?.slideId).toBe('d-zero');
    expect(wrongBranch(slide, '7')?.slideId).toBe('d-zero');
    expect(wrongBranch(slide, '6 + 2h')).toBeNull();
  });

  it('only counts an answer with a letter in it as a leftover', () => {
    expect(leftoverExpr('6 + h')).not.toBeNull();
    expect(leftoverExpr('6')).toBeNull();
    expect(leftoverExpr('3 + 4')).toBeNull();
    expect(leftoverExpr('6 +')).toBeNull();
    expect(leftoverExpr('6 m/s', 'm/s')).toBeNull();
    expect(leftoverExpr('six')).toBeNull();
    expect(leftoverExpr('x10')).toBeNull();
    expect(leftoverExpr(42)).toBeNull();
  });
});

describe('the numeric registry with a leftover letter', () => {
  it('lets an answer with a variable in it be checked', () => {
    expect(numeric.isComplete(slide, '6 + h')).toBe(true);
    expect(numeric.isComplete(slide, 'h')).toBe(true);
    expect(numeric.isComplete(slide, '6 +')).toBe(false);
    expect(numeric.isComplete(slide, '')).toBe(false);
  });

  it('keeps a number typed with its unit out, as before', () => {
    const withUnit = lessonSchema.parse(lessonOf(`      answer: 6\n      unit: "m/s"`)).slides[0];
    expect(numeric.isComplete(withUnit, '6 m/s')).toBe(false);
  });

  it('grades it wrong, matched or not', () => {
    expect(numeric.check(slide, '6 + h')).toBe(false);
    expect(numeric.check(slide, 'h + 1')).toBe(false);
    expect(numeric.check(slide, '6')).toBe(true);
  });

  it('traces which wrong line it hit', () => {
    expect(numeric.trace(slide, 'h + 6')).toEqual({ wrong: 1 });
    expect(numeric.trace(slide, 'h*h')).toEqual({ wrong: 2 });
    expect(numeric.trace(slide, '7')).toEqual({ wrong: 0 });
    expect(numeric.trace(slide, 'h + 1')).toEqual({});
  });
});

describe('derivative-meaning', () => {
  const lesson = compileLesson(
    readFileSync(
      fileURLToPath(new URL('../prisma/lessons/derivative-meaning.prism', import.meta.url)),
      'utf8'
    )
  );
  const faded = lesson.slides.find((s) => s.id === 'd-faded')!;

  it('sends 6 + h, however it is written, to the nearly-there detour', () => {
    for (const text of ['6 + h', 'h+6', '(12 + 2h)/2'])
      expect(wrongBranch(faded, text)?.slideId).toBe('d-detour-zero');
  });
});
