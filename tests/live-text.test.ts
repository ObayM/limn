import { describe, it, expect } from 'vitest';
import { compileLesson } from '@/engine/lang';
import { lessonSchema } from '@/engine/ir/lesson';
import { fillLive } from '@/engine/live';
import { verifyLesson } from '@/engine/verify';

const SCENE = `    scene plane {
      x: [0, 10]
      y: [0, 10]
      alt: "a point you can slide"
      param R = 6 { range: [1, 12], step: 1 }
      param loose = 3
      bool on = true
      slider R
    }`;

const CIRCUIT = `    scene circuit {
      x: [-1, 9]
      y: [-1, 5]
      alt: "a battery and a resistor"
      param R = 6 { range: [1, 12], step: 1 }
      battery B = (0, 0) -> (0, 4) { emf: 12 }
      wire top = (0, 4) -> (8, 4)
      resistor Rx = (8, 4) -> (8, 0) { ohm: R }
      wire back = (8, 0) -> (0, 0)
    }`;

const slideOf = (body: string) =>
  lessonSchema.parse(compileLesson(`lesson "L" {\n  slide "s" {\n    id: "s"\n${body}\n  }\n}`))
    .slides[0];
const failing = (body: string) => () => slideOf(body);

describe('a live value in the text', () => {
  it('keeps the text as written and lowers the expression beside it', () => {
    const slide = slideOf(`    > Twelve volts over \${R} ohms is \${12 / R} amperes.\n${SCENE}`);
    expect(slide.body![0]).toEqual({
      kind: 'prose',
      text: 'Twelve volts over ${R} ohms is ${12 / R} amperes.',
    });
    expect(Object.keys(slide.live!)).toEqual(['R', '12 / R']);
    expect(fillLive('${R} and ${12 / R}', slide.live!, { R: 4 })).toBe('4 and 3');
  });

  it('leaves a slide with no live value without the field', () => {
    expect(slideOf(`    > Plain text.\n${SCENE}`).live).toBeUndefined();
  });

  it('reads a circuit, in a callout and in a law too', () => {
    const slide = slideOf(
      `    tip {\n      > The current is \${I_Rx} A.\n    }\n    law "Ohm" {\n      tex: "I = V/R"\n      > Here \${sig(V_Rx, 3)} V.\n    }\n${CIRCUIT}`
    );
    expect(Object.keys(slide.live!)).toEqual(['I_Rx', 'sig(V_Rx, 3)']);
  });

  it('keeps how sci() writes a number', () => {
    const slide = slideOf(`    > \${sci(R * 1100, 2)}\n${SCENE}`);
    expect(fillLive('${sci(R * 1100, 2)}', slide.live!, { R: 6 })).toBe('6.6 × 10³');
  });

  it('shows ? for a value that is not a number', () => {
    const slide = slideOf(`    > \${1 / (R - 6)}\n${SCENE}`);
    expect(fillLive('${1 / (R - 6)}', slide.live!, { R: 6 })).toBe('?');
  });

  it('leaves what it does not know alone', () => {
    expect(fillLive('${answer("bet")} then ${x}', {}, {})).toBe('${answer("bet")} then ${x}');
  });

  it('is not what answer() and recall() are', () => {
    const lesson = lessonSchema.parse(
      compileLesson(`lesson "L" {
  slide "a" {
    id: "bet"
    quiz {
      ask "Pick"
      * "one"
      - "two"
    }
  }
  slide "b" {
    > 'You said \${answer("bet")}, and R is \${R}.'
${SCENE}
  }
}`)
    );
    expect(Object.keys(lesson.slides[1].live!)).toEqual(['R']);
  });

  it('leaves the names a vary slide fills to the variant', () => {
    const slide = slideOf(`    > With \${a} and \${R}.
${SCENE}
    numeric {
      ask "What is \${a} doubled?"
      vary a in [2, 3]
      answer: 2 * a
    }`);
    expect(Object.keys(slide.live!)).toEqual(['R']);
  });

  it('refuses a name the scene does not have', () => {
    expect(failing(`    > \${Rr}\n${SCENE}`)).toThrow(/"Rr" is not defined here.*did you mean "R"/);
  });

  it('refuses a slide with no scene to read', () => {
    expect(failing('    > ${R}')).toThrow(/\$\{R\}.*no scene/);
  });

  it('refuses an expression that does not parse', () => {
    expect(failing(`    > \${R +}\n${SCENE}`)).toThrow(/bad expression in \$\{R \+\}/);
  });
});

describe('a number you drag in the text', () => {
  it('keeps the mark in the text as written', () => {
    const slide = slideOf(`    > Try [\${R} Ω]{drag:R}.\n${SCENE}`);
    expect(slide.body![0]).toEqual({ kind: 'prose', text: 'Try [${R} Ω]{drag:R}.' });
  });

  it('needs a param on the slide', () => {
    expect(failing(`    > [\${R}]{drag:Rr}\n${SCENE}`)).toThrow(
      /\{drag:Rr\}.*no param "Rr".*did you mean "R"/
    );
    expect(failing(`    > [x]{drag:on}\n${SCENE}`)).toThrow(/no param "on"/);
    expect(failing('    > [x]{drag:R}')).toThrow(/no param "R"/);
  });

  it('needs that param to have a min and a max', () => {
    expect(failing(`    > [\${loose}]{drag:loose}\n${SCENE}`)).toThrow(
      /param "loose" needs a range:/
    );
  });

  it('is refused inside an exercise or a goal', () => {
    expect(
      failing(
        `${SCENE}\n    quiz {\n      ask "Is [\${R}]{drag:R} big?"\n      * "yes"\n      - "no"\n    }`
      )
    ).toThrow(/take \[\.\.\.\]\{drag:\.\.\.\} out of the exercise or goal/);
  });

  it('is not flagged as a latin letter in arabic text', () => {
    const lesson = lessonSchema.parse(
      compileLesson(
        `lesson "L" {\n  slide "s" {\n    id: "s"\n    > المقاومة [\${R}]{drag:R} والتيار \${12 / R}\n${SCENE}\n  }\n}`
      )
    );
    expect(verifyLesson(lesson).filter((f) => f.code === 'V_AR_LATIN')).toEqual([]);
  });
});
