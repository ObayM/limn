import { describe, it, expect } from 'vitest';
import { compileLesson, CompileError } from '@/engine/lang';
import { parseSpecies, unpaired, momentValue, moment } from '@/engine/chem/orbitals';

const numeric = (lines: string) => `lesson "Magnets" {
  slide "Moment" {
    id: "moment"
    numeric {
      ask "What is the magnetic moment of Fe3+ in BM?"
${lines}
    }
  }
}`;

const fails = (src: string) => {
  try {
    compileLesson(src);
  } catch (e) {
    return e as CompileError;
  }
  throw new Error('compiled');
};

describe('moment as a number', () => {
  it('is sqrt(n(n+2)) and agrees with the text form', () => {
    const fe3 = parseSpecies('Fe3+');
    expect(unpaired(fe3)).toBe(5);
    expect(momentValue(fe3)).toBeCloseTo(Math.sqrt(35), 10);
    expect(moment(fe3)).toBe(momentValue(fe3).toFixed(2));
  });
});

describe('unpaired() and moment() in expect:', () => {
  it('accepts the right answer', () => {
    const lesson = compileLesson(
      numeric('      answer: 5.92\n      tolerance: 0.01\n      expect: moment("Fe3+")')
    );
    expect((lesson.slides[0].exercise as any).answers).toEqual([5.92]);
    expect(() =>
      compileLesson(numeric('      answer: 5\n      expect: unpaired("Fe3+")'))
    ).not.toThrow();
  });

  it('takes arithmetic around the call', () => {
    expect(() =>
      compileLesson(numeric('      answer: 10\n      expect: unpaired("Fe3+") + unpaired("Mn2+")'))
    ).not.toThrow();
  });

  it('fails with the expect: error on a wrong answer', () => {
    const err = fails(
      numeric('      answer: 4.9\n      tolerance: 0.01\n      expect: moment("Fe3+")')
    );
    expect(err.message).toMatch(/expect: works out to 5\.916/);
  });

  it('checks every combination under vary', () => {
    const err = fails(
      numeric(
        '      vary a in [1, 2]\n      answer: 5.92 + a - a\n      tolerance: 0.01\n      expect: moment("Fe2+")'
      )
    );
    expect(err.message).toMatch(/expect: works out to 4\.8989/);
  });

  it('refuses a species it cannot read', () => {
    expect(fails(numeric('      answer: 5\n      expect: unpaired("Xx")')).message).toMatch(
      /unpaired\("Xx"\)/
    );
    expect(fails(numeric('      answer: 5\n      expect: unpaired("Fe3")')).message).toMatch(
      /not a species/
    );
  });

  it('wants one quoted species', () => {
    expect(fails(numeric('      answer: 5\n      expect: moment(5)')).message).toMatch(
      /quoted species/
    );
    expect(fails(numeric('      answer: 5\n      expect: moment()')).message).toMatch(
      /quoted species/
    );
  });

  it('works in a let that folds at compile time', () => {
    const lesson = compileLesson(`lesson "L" {
  slide "S" {
    id: "s"
    scene plane {
      x: [-6, 6]
      y: [-6, 6]
      let n = unpaired("Fe3+")
      point p = (n, 0)
    }
  }
}`);
    const scene = (lesson.slides[0] as any).scenes?.[0] ?? (lesson.slides[0] as any).scene;
    expect(JSON.stringify(scene)).toContain('"x":5');
  });
});

describe('unpaired() and moment() anywhere the student sees', () => {
  const plane = (body: string) => `lesson "L" {
  slide "S" {
    id: "s"
    scene plane {
      x: [-4, 4]
      y: [-4, 4]
      param n = 1 { range: [0, 5], step: 1 }
${body}
    }
  }
}`;

  it('is refused in a live label and says to use expect:', () => {
    const err = fails(plane('      label at (0, 0) = "${moment(\\"Fe3+\\")} BM"'));
    expect(err.message).toMatch(/only works in expect:/);
  });

  it('is refused in a live position', () => {
    const err = fails(plane('      point p = (n, unpaired("Fe3+"))'));
    expect(err.message).toMatch(/only works in expect:/);
  });
});
