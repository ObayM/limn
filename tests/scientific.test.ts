import { describe, it, expect } from 'vitest';
import { compile, compileLesson } from '@/engine/lang';
import { lessonSchema } from '@/engine/ir/lesson';
import { evalText } from '@/engine/expr';
import { sciText, sigText, meterReading } from '@/engine/format';
import { parseNumber, formatAnswer, withinTolerance } from '@/engine/checks/number';
import { exercises } from '@/components/lesson/exercises';
import { instantiate } from '@/engine/runtime/variant';

describe('writing a number in scientific notation', () => {
  it.each([
    [2.5e20, 2, '2.5 × 10²⁰'],
    [2.4999999999999997e20, 2, '2.5 × 10²⁰'],
    [1.6e-19, 2, '1.6 × 10⁻¹⁹'],
    [6.606e15, 3, '6.61 × 10¹⁵'],
    [3e8, 3, '3 × 10⁸'],
    [-4.2e-3, 2, '-4.2 × 10⁻³'],
    [7.25, 3, '7.25'],
    [0, 3, '0'],
    [NaN, 3, '?'],
  ])('sci(%d, %d) reads %s', (x, digits, text) => {
    expect(sciText(x, digits)).toBe(text);
  });

  it('defaults to three significant figures', () => {
    expect(sciText(123456)).toBe('1.23 × 10⁵');
  });

  it.each([
    [1234.5678, 3, '1230'],
    [0.012345, 2, '0.012'],
    [42, 3, '42'],
    [2.5e20, 2, '2.5 × 10²⁰'],
    [1.6e-19, 2, '1.6 × 10⁻¹⁹'],
  ])('sig(%d, %d) stays plain while it is readable: %s', (x, digits, text) => {
    expect(sigText(x, digits)).toBe(text);
  });
});

describe('sci() and sig() in scene text', () => {
  const label = (text: string, state = '') => {
    const ir = compile(
      `scene plane {\n  x: [0, 4]\n  y: [0, 4]\n${state}  label at (1, 1) = "${text}"\n}`
    );
    const obj = ir.objects.find((o) => o.type === 'label');
    if (obj?.type !== 'label' || typeof obj.text === 'string') throw new Error('no live label');
    return (scope: Record<string, number> = {}) => evalText(obj.text as never, scope);
  };

  it('formats a live value', () => {
    const read = label('N = ${sci(Q / 1.6e-19, 2)}', '  param Q = 40 { range: [0, 80] }\n');
    expect(read({ Q: 40 })).toBe('N = 2.5 × 10²⁰');
    expect(read({ Q: 8 })).toBe('N = 5 × 10¹⁹');
  });

  it('keeps the format when every argument is a constant', () => {
    expect(label('e = ${sci(1.6e-19, 2)} C')()).toBe('e = 1.6 × 10⁻¹⁹ C');
    expect(label('v = ${sig(2.2e6 / 3, 3)}')()).toBe('v = 733000');
  });

  it('still rounds the value when it is used in maths', () => {
    expect(label('${sig(1234.5678, 2) + 1}')()).toBe('1201');
  });

  it('leaves plain ${} exactly as it was', () => {
    expect(label('${2.5}')()).toBe('2.5');
    expect(label('${1 / 3}')()).toBe('0.33');
  });
});

describe('fixed() in scene text', () => {
  const label3 = (text: string, state = '') => {
    const ir = compile(
      `scene space3 {\n  x: [-4, 4]\n  y: [-4, 4]\n  z: [-4, 4]\n${state}  label3 at (0, 0, 1) = "${text}"\n}`
    );
    const obj = ir.objects.find((o) => o.type === 'label3');
    if (obj?.type !== 'label3' || typeof obj.text === 'string') throw new Error('no live label3');
    return (scope: Record<string, number> = {}) => evalText(obj.text as never, scope);
  };

  it('keeps its decimals when the value folds to a constant, the same as a live one', () => {
    const live = label3('${fixed(12 * sin(rad(th)), 2)}', '  param th = 30 { range: [0, 90] }\n');
    expect(live({ th: 30 })).toBe('6.00');
    expect(label3('${fixed(12 * sin(rad(30)), 2)}')()).toBe('6.00');
  });
});

describe('typing an answer in scientific notation', () => {
  it.each([
    ['2.5e20', 2.5e20],
    ['2.5×10^20', 2.5e20],
    ['2.5 × 10^20', 2.5e20],
    ['2.5x10^20', 2.5e20],
    ['2.5X10^20', 2.5e20],
    ['2.5*10^20', 2.5e20],
    ['2.5·10^20', 2.5e20],
    ['2.5×10²⁰', 2.5e20],
    ['1.6×10^-19', 1.6e-19],
    ['1.6 × 10^(−19)', 1.6e-19],
    ['1.6×10⁻¹⁹', 1.6e-19],
    ['10^20', 1e20],
    ['-3×10^8', -3e8],
  ])('reads %j', (typed, n) => {
    expect(parseNumber(typed)).toBe(n);
  });

  it.each(['2.5×', '×10^20', '2.5×10', '2.5×10^', '2.5×20^10', '2^10', '10^2.5', '2.5 10^20', 'x'])(
    'does not guess at %j',
    (typed) => expect(parseNumber(typed)).toBeNaN()
  );

  it('still reads ten as ten', () => {
    expect(parseNumber('10')).toBe(10);
  });
});

describe('how close an answer has to be', () => {
  it('keeps an absolute tolerance as it was', () => {
    expect(withinTolerance(2.04, 2, { tolerance: 0.05 })).toBe(true);
    expect(withinTolerance(2.06, 2, { tolerance: 0.05 })).toBe(false);
  });

  it('forgives float noise on a huge answer that no absolute tolerance covers', () => {
    const worked = 2.5e20 + 131072;
    expect(worked).not.toBe(2.5e20);
    expect(withinTolerance(2.5e20, worked, { tolerance: 1e-6 })).toBe(true);
    expect(withinTolerance(2.6e20, worked, { tolerance: 1e-6 })).toBe(false);
  });

  it('takes a share of the answer', () => {
    const ex = { tolerance: 0, relTolerance: 0.02 };
    expect(withinTolerance(2.54e20, 2.5e20, ex)).toBe(true);
    expect(withinTolerance(2.56e20, 2.5e20, ex)).toBe(false);
    expect(withinTolerance(1.61e-19, 1.6e-19, ex)).toBe(true);
    expect(withinTolerance(1.7e-19, 1.6e-19, ex)).toBe(false);
    expect(withinTolerance(0, 1.6e-19, ex)).toBe(false);
  });
});

describe('tolerance: in percent', () => {
  const numeric = (body: string) =>
    lessonSchema.parse(
      compileLesson(
        `lesson "L" {\n  slide "s" {\n    id: "s"\n    numeric {\n      ask "q"\n${body}\n    }\n  }\n}`
      )
    ).slides[0];
  const check = (slide: ReturnType<typeof numeric>, typed: string) =>
    exercises.numeric.check(slide, typed);

  it('lands in the ir as a fraction, with no absolute slack beside it', () => {
    const ex = numeric('      answer: 40 / 1.6e-19\n      tolerance: 2%').exercise;
    expect(ex).toMatchObject({ kind: 'numeric', tolerance: 0, relTolerance: 0.02 });
  });

  it('is absent when the author did not ask for it', () => {
    expect(numeric('      answer: 2\n      tolerance: 0.05').exercise).not.toHaveProperty(
      'relTolerance'
    );
  });

  it('grades a typed answer the way the book writes it', () => {
    const slide = numeric('      answer: 40 / 1.6e-19\n      tolerance: 2%');
    expect(check(slide, '2.5×10^20')).toBe(true);
    expect(check(slide, '2.5e20')).toBe(true);
    expect(check(slide, '2.54 × 10^20')).toBe(true);
    expect(check(slide, '2.6×10^20')).toBe(false);
    expect(check(slide, '2.5×10^19')).toBe(false);
  });

  it('grades an exact huge answer with no tolerance written at all', () => {
    const slide = numeric('      answer: 40 / 1.6e-19');
    expect(check(slide, '2.5×10^20')).toBe(true);
    expect(check(slide, '2.51×10^20')).toBe(false);
  });

  it('does not let zero pass for a tiny answer', () => {
    const slide = numeric('      answer: 1.6e-19\n      tolerance: 1%');
    expect(check(slide, '1.6×10^-19')).toBe(true);
    expect(check(slide, '0')).toBe(false);
    expect(check(slide, '1.6×10^-18')).toBe(false);
  });

  it('scales with the answer under vary', () => {
    const slide = numeric(
      '      vary Q in [8, 40]\n      answer: Q / 1.6e-19\n      expect: Q / 1.6e-19\n      tolerance: 1%'
    );
    const small = instantiate(slide, 0);
    const big = instantiate(slide, 1);
    expect(check(small, '5×10^19')).toBe(true);
    expect(check(small, '2.5×10^20')).toBe(false);
    expect(check(big, '2.5×10^20')).toBe(true);
  });

  it('lets expect: agree within the same share', () => {
    expect(() =>
      numeric('      answer: 2.5e20\n      expect: 40 / 1.6e-19\n      tolerance: 1%')
    ).not.toThrow();
    expect(() =>
      numeric('      answer: 2.9e20\n      expect: 40 / 1.6e-19\n      tolerance: 1%')
    ).toThrow(/expect: works out to/);
  });

  it.each([
    ['0%', /above 0% and under 100%/],
    ['100%', /above 0% and under 100%/],
  ])('refuses tolerance: %s', (value, message) => {
    expect(() => numeric(`      answer: 2\n      tolerance: ${value}`)).toThrow(message);
  });

  it('still reads a modulo expression as a number', () => {
    expect(numeric('      answer: 2\n      tolerance: 5 % 3').exercise).toMatchObject({
      tolerance: 2,
    });
  });
});

describe('showing the answer back', () => {
  it.each([
    [2.4999999999999997e20, 1e-6, 0.02, '2.5 × 10²⁰'],
    [1.6e-19, 1e-6, 0, '1.6 × 10⁻¹⁹'],
    [6.02214076e23, 1e-6, 0.001, '6.022 × 10²³'],
    [6227020800, 1e-6, 0, '6227020800'],
    [0.8, 0.001, 0, '0.8'],
    [21.333333, 0.05, 0, '21.33'],
    [0, 1e-6, 0, '0'],
  ])('%d reads %s', (value, tolerance, rel, text) => {
    expect(formatAnswer(value, tolerance, rel)).toBe(text);
  });
});

describe('a meter reading', () => {
  it.each([
    [3, 'A', '3.00 A'],
    [12.5, 'V', '12.5 V'],
    [0, 'A', '0.00 A'],
    [0.5, 'A', '0.50 A'],
    [0.005, 'A', '5.00 mA'],
    [0.05, 'A', '50.0 mA'],
    [0.00002, 'A', '20.0 µA'],
    [0.02, 'V', '20.0 mV'],
    [NaN, 'A', '? A'],
  ])('%d %s reads %s', (x, unit, text) => {
    expect(meterReading(x, unit)).toBe(text);
  });
});
