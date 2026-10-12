import { describe, it, expect } from 'vitest';
import { latinSceneText } from '@/engine/artex/sceneText';

const R = '⁧';
const L = '⁦';
const P = '⁩';
const rtl = (s: string) => R + s + P;
const ltr = (s: string) => L + s + P;

describe('scene text with no arabic in it', () => {
  it.each(['Q = 7 C', 'I₁', '3 A', 'v = 5 cm/s', '', 'P(3, -4)', 'θ = 54.7°'])(
    'leaves %j alone',
    (s) => expect(latinSceneText(s)).toBe(s)
  );
});

describe('arabic scene text under latin notation', () => {
  it('reads right to left as one unit', () => {
    expect(latinSceneText('كام مرة؟')).toBe(rtl('كام مرة؟'));
    expect(latinSceneText('المرحلة 2')).toBe(rtl('المرحلة 2'));
  });

  it('keeps a number and its unit together, left to right', () => {
    expect(latinSceneText('الميل 1 = 3 A')).toBe(rtl(`الميل 1 = ${ltr('3 A')}`));
    expect(latinSceneText('مرّ 4 مرة في 2.3 s')).toBe(rtl(`مرّ 4 مرة في ${ltr('2.3 s')}`));
    expect(latinSceneText('السرعة 5 cm/s')).toBe(rtl(`السرعة ${ltr('5 cm/s')}`));
    expect(latinSceneText('الشحنة −3 µC')).toBe(rtl(`الشحنة ${ltr('−3 µC')}`));
    expect(latinSceneText('المقاومة 6Ω')).toBe(rtl(`المقاومة ${ltr('6Ω')}`));
  });

  it('keeps a whole formula together once a symbol starts it', () => {
    expect(latinSceneText('الشحنة Q = 7 C')).toBe(rtl(`الشحنة ${ltr('Q = 7 C')}`));
    expect(latinSceneText('عند t = 2 s التيار 3 A')).toBe(
      rtl(`عند ${ltr('t = 2 s')} التيار ${ltr('3 A')}`)
    );
    expect(latinSceneText('عدد الإلكترونات N = Q/e')).toBe(
      rtl(`عدد الإلكترونات ${ltr('N = Q/e')}`)
    );
  });

  it('keeps scientific notation with its unit', () => {
    expect(latinSceneText('الشحنة 1.6 × 10^-19 C')).toBe(rtl(`الشحنة ${ltr('1.6 × 10^-19 C')}`));
    expect(latinSceneText('العدد 2.5×10²⁰ e')).toBe(rtl(`العدد ${ltr('2.5×10²⁰ e')}`));
  });

  it('leaves sentence punctuation and outer brackets in the arabic flow', () => {
    expect(latinSceneText('التيار 3 A.')).toBe(rtl(`التيار ${ltr('3 A')}.`));
    expect(latinSceneText('التيار I، والشحنة Q')).toBe(
      rtl(`التيار ${ltr('I')}، والشحنة ${ltr('Q')}`)
    );
    expect(latinSceneText('التيار (I)')).toBe(rtl(`التيار (${ltr('I')})`));
    expect(latinSceneText('السرعة (5 cm/s) ثابتة')).toBe(rtl(`السرعة (${ltr('5 cm/s')}) ثابتة`));
    expect(latinSceneText('الدالة f(x) هنا')).toBe(rtl(`الدالة ${ltr('f(x)')} هنا`));
  });

  it('does not touch a label whose author already placed the isolates', () => {
    const manual = rtl(`الميل 1 = ${ltr('3 A')}`);
    expect(latinSceneText(manual)).toBe(manual);
  });
});
