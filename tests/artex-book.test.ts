import { describe, it, expect } from 'vitest';
import { arabicMath, bookMath } from '@/engine/artex';
import { bookNames } from '@/engine/artex/bookLetters';
import { bookSceneText, figureTex } from '@/engine/artex/bookText';

const body = (tex: string, names?: string) =>
  bookMath(tex, false, false, names).replace(/^<math[^>]*>|<\/math>$/g, '');
const bare = (text: string) => text.replace(/[\u2067\u2069\u200A]/g, '');

describe('the book letters', () => {
  it('writes dotless letters and open functions, and leaves the older mapping alone', () => {
    expect(body('b')).toBe('<mi>ٮ</mi>');
    expect(body('n')).toBe('<mi>ں</mi>');
    expect(body('c')).toBe('<mi>حـ</mi>');
    expect(body('x')).toBe('<mi>س</mi>');
    expect(body('\\sin')).toBe('<mi>حـا</mi>');
    expect(body('\\cos')).toBe('<mi>حـتا</mi>');
    expect(arabicMath('b', false).html).toContain('<mi>ب</mi>');
    expect(arabicMath('\\sin', false).html).toContain('<mi>جا</mi>');
  });

  it('moves a letter that would clash with another in the same formula', () => {
    expect(body('t')).toBe('<mi>ں</mi>');
    expect(body('nt')).toContain('<mi>ز</mi>');
    expect(body('aA')).toContain('<mi>أ\u064E</mi>');
  });

  it('keeps one letter per symbol across a reply', () => {
    const names = bookNames('Let $t$ be time and $n$ the number of moles.');
    expect(body('t', names)).toBe('<mi>ز</mi>');
    expect(body('n', names)).toBe('<mi>ں</mi>');
  });

  it('marks primes on the letter', () => {
    expect(body("f'")).toBe('<mi>د\u064E</mi>');
    expect(body("f''")).toBe('<mi>د\u064B</mi>');
  });
});

describe('the book numbers', () => {
  it('keeps a raised number in one piece, so it reads in order', () => {
    expect(body('30^\\circ')).toContain('<msup><mn>٣٠</mn>');
    expect(body('3.5^2')).toBe('<msup><mn>٣٫٥</mn><mn>٢</mn></msup>');
    expect(body('12_3')).toBe('<msub><mn>١٢</mn><mn>٣</mn></msub>');
    expect(body('2x^2')).toContain('<mn>٢</mn>');
  });

  it('spaces a sign that starts a new piece as an operator', () => {
    const pieces = bookMath('a + b - c = -d', false, true).split('<wbr>');
    expect(pieces[1]).toContain('<mo form="infix">+</mo>');
    expect(pieces[2]).toContain('<mo form="infix">−</mo>');
    expect(pieces[3]).toContain('<mo form="prefix">−</mo>');
  });
});

describe('figure labels', () => {
  it('reads a label that is all maths as a formula', () => {
    expect(figureTex('x^2')).toBe('x^{2}');
    expect(figureTex('θ = 30°')).toContain('30^{\\circ}');
    expect(figureTex('AB')).toBe('AB');
  });

  it('leaves words and plain numbers as text', () => {
    expect(figureTex('Force')).toBeNull();
    expect(figureTex('42')).toBeNull();
    expect(figureTex('السرعة')).toBeNull();
  });

  it('maps names inside Arabic words and keeps the digits western', () => {
    expect(bare(bookSceneText('النقطة B'))).toBe('النقطة ٮ');
    expect(bare(bookSceneText('الطول 5 cm'))).toBe('الطول 5 سم');
    expect(bookSceneText('hello')).toBe('hello');
  });
});
