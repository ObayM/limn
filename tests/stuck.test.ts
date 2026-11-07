import { describe, it, expect } from 'vitest';
import { compileLesson } from '@/engine/lang';
import { lessonSchema, slideProse } from '@/engine/ir/lesson';
import { checkStandard } from '@/engine/standard';

const lessonOf = (body: string, head = '') =>
  lessonSchema.parse(
    compileLesson(`lesson "L" {\n${head}\n  slide "s" {\n    id: "s"\n${body}\n  }\n}`)
  );
const slideOf = (body: string, head = '') => lessonOf(body, head).slides[0];
const failing = (body: string) => () => slideOf(body);
const codes = (body: string) => checkStandard(lessonOf(body)).map((f) => f.code);

const steps = (...tex: string[]) => tex.map((t) => `        step "${t}"`).join('\n');

const numeric = (ladder: string, ask = "If $y = x^3$, find $y''$ at $x = 2$") => `    numeric {
      ask "${ask}"
      answer: 12
      worked {
${ladder}
      }
    }`;

const CLIMB = steps(
  "y'' \\\\text{ at } x = 2",
  "y' = 3x^2",
  "y'' = \\\\new{6x}",
  "y''(2) = 6 \\\\cdot 2 = 12"
);

describe('a worked ladder inside an exercise', () => {
  it('compiles to the exercise, not the body', () => {
    const slide = slideOf(numeric(CLIMB));
    expect(slide.body).toBeUndefined();
    expect(slide.exercise!.stuck).toEqual({
      steps: [
        { tex: "y'' \\text{ at } x = 2" },
        { tex: "y' = 3x^2" },
        { tex: "y'' = \\textcolor{primary}{6x}" },
        { tex: "y''(2) = 6 \\cdot 2 = 12" },
      ],
    });
  });

  it('keeps whys, details and the closing > lines', () => {
    const slide = slideOf(
      numeric(`        step "y'' \\\\text{ at } x = 2" { why: "Differentiate twice, then put in $x = 2$" }
        step "y' = 3x^2" { why: "Power rule", detail { step "(x^3)' = 3x^2" } }
        step "y'' = 6x"
        step "y''(2) = 12"
        > So $y''(2) = 12$.`)
    );
    expect(slide.exercise!.stuck).toMatchObject({
      steps: [
        { why: 'Differentiate twice, then put in $x = 2$' },
        { why: 'Power rule', detail: [{ tex: "(x^3)' = 3x^2" }] },
        {},
        {},
      ],
      text: "So $y''(2) = 12$.",
    });
  });

  it('stays out of the slide text, so it is not on screen before it is asked for', () => {
    expect(slideProse(slideOf(numeric(CLIMB)))).toBe('');
  });

  it('goes on any exercise kind, and in a bank', () => {
    const quiz = slideOf(`    quiz {
      ask "Pick one"
      * "$12$"
      - "$6$"
      worked {
${steps('a', 'b', 'c')}
      }
    }`);
    expect(quiz.exercise!.stuck!.steps).toHaveLength(3);
    const bank = lessonOf(
      `    cat: "r"\n${numeric(CLIMB).replace('answer: 12', 'answer: 12\n      skill: "d2"')}`,
      '  kind: "bank"\n  skills: ["d2"]'
    );
    expect(bank.slides[0].exercise!.stuck!.steps).toHaveLength(4);
  });

  it('takes three to six steps', () => {
    expect(failing(numeric(steps('a', 'b')))).toThrow(/at least 3 steps/);
    expect(failing(numeric(steps('a', 'b', 'c', 'd', 'e', 'f', 'g')))).toThrow(/at most 6 steps/);
    expect(
      slideOf(numeric(steps('a', 'b', 'c', 'd', 'e', 'f'))).exercise!.stuck!.steps
    ).toHaveLength(6);
  });

  it('has no title, since the button names it', () => {
    expect(failing(numeric(CLIMB).replace('worked {', 'worked "Stuck?" {'))).toThrow(
      /takes no title/
    );
  });

  it('is one per exercise', () => {
    const twice = numeric(CLIMB).replace(
      /\n    }$/,
      `      worked {\n${steps('a', 'b', 'c')}\n      }\n    }`
    );
    expect(failing(twice)).toThrow(/already has its worked ladder/);
  });

  it('refuses a numeric that varies, whose numbers the fixed steps would get wrong', () => {
    const varying = `    numeric {
      ask "Find \${a} + 1"
      vary a in [1, 2]
      answer: a + 1
      worked {
${steps('a', 'b', 'c')}
      }
    }`;
    expect(failing(varying)).toThrow(/numeric that varies/);
  });

  it('cannot fill in values', () => {
    expect(
      failing(
        numeric(CLIMB.replace('y\' = 3x^2"', 'y\' = 3x^2" { why: "you said ${answer(\\"s\\")}" }'))
      )
    ).toThrow(/cannot fill in/);
  });

  it('checks the steps like any worked block', () => {
    expect(failing(numeric(steps('a', '$b$', 'c')))).toThrow(/leave out the \$/);
  });
});

describe('verify reads the ladder', () => {
  it('warns when the last step never reaches the answer', () => {
    expect(codes(numeric(steps("y'' at x = 2", "y' = 3x^2", "y'' = 6x")))).toContain(
      'V_STUCK_NO_ANSWER'
    );
    expect(codes(numeric(CLIMB))).not.toContain('V_STUCK_NO_ANSWER');
  });

  it('reads a last step that carries its unit', () => {
    for (const end of [
      'y = 12\\ \\Omega',
      'y = 12\\,\\text{A}',
      'y = 12\\ \\text{m/s}',
      'y = 12^\\circ',
      'y = 12^{\\circ}',
      'y = 12°',
    ])
      expect(codes(numeric(steps('a', "y' = 3x^2", end)))).not.toContain('V_STUCK_NO_ANSWER');
    expect(codes(numeric(steps('a', "y' = 3x^2", 'y = 12x')))).toContain('V_STUCK_NO_ANSWER');
  });

  it('reads a power of ten, and a quiz option that ends in a unit', () => {
    const rate = (end: string) => `    numeric {
      ask "How many electrons a second?"
      answer: 2e16
      worked {
${steps('a', 'b', end)}
      }
    }`;
    expect(codes(rate('N = 2 \\\\times 10^{16}'))).not.toContain('V_STUCK_NO_ANSWER');
    expect(codes(rate('N = 3 \\\\times 10^{16}'))).toContain('V_STUCK_NO_ANSWER');
    const count = (end: string) => `    quiz {
      ask "How many electrons?"
      * "$2.5 \\\\times 10^{20}\\\\ \\\\text{electrons}$"
      - "$1.25 \\\\times 10^{20}\\\\ \\\\text{electrons}$"
      worked {
${steps('a', 'b', end)}
      }
    }`;
    expect(codes(count('N = 2.5 \\\\times 10^{20}'))).not.toContain('V_STUCK_NO_ANSWER');
    expect(codes(count('N = 1.25 \\\\times 10^{20}'))).toContain('V_STUCK_NO_ANSWER');
  });

  it('counts the closing lines as the end of the climb', () => {
    const ladder = `${steps('a', "y' = 3x^2", "y'' = 6x")}\n        > So $y''(2) = 12$.`;
    expect(codes(numeric(ladder))).not.toContain('V_STUCK_NO_ANSWER');
  });

  it('warns when an earlier step already gives the answer away', () => {
    const found = checkStandard(lessonOf(numeric(steps('a', 'y = 12', 'b', 'y = 12'))));
    expect(found.find((f) => f.code === 'V_STUCK_LEAKS_EARLY')).toMatchObject({
      slideId: 's',
      severity: 'warning',
      message: expect.stringMatching(/^step 2 /),
    });
  });

  it('reads only a step math line for a leak, not the prose in its why', () => {
    const withWhy = (math: string) =>
      `        step "a" { why: "so it comes to $12$ in the end" }\n        step "${math}"\n        step "y = 12"`;
    expect(codes(numeric(withWhy('b')))).not.toContain('V_STUCK_LEAKS_EARLY');
    expect(codes(numeric(withWhy('y = 12')))).toContain('V_STUCK_LEAKS_EARLY');
  });

  it('does not call it a leak when the question itself shows that number', () => {
    const ladder = steps('x = 12', 'b', 'y = 12');
    expect(codes(numeric(ladder))).toContain('V_STUCK_LEAKS_EARLY');
    expect(codes(numeric(ladder, 'Take $x = 12$ and find y'))).not.toContain('V_STUCK_LEAKS_EARLY');
  });

  it('matches a quiz answer as math, not as a piece of a longer line', () => {
    const quiz = (ladder: string) => `    quiz {
      ask "f''(0) = ?"
      * "$-10$"
      - "$5$"
      worked {
${ladder}
      }
    }`;
    expect(codes(quiz(steps('a', "f''(x) = 6x - 10", "f''(0) = -10")))).not.toContain(
      'V_STUCK_LEAKS_EARLY'
    );
    expect(codes(quiz(steps('a', "f''(x) = 6x - 10", "f''(0) = -10")))).not.toContain(
      'V_STUCK_NO_ANSWER'
    );
    expect(codes(quiz(steps('a', "f''(0) = -10", 'b')))).toEqual(
      expect.arrayContaining(['V_STUCK_LEAKS_EARLY', 'V_STUCK_NO_ANSWER'])
    );
  });

  it('reads an answer that is a whole equation as the equation, not its last side', () => {
    const quiz = (ladder: string) => `    quiz {
      ask "Which relation holds on the unit circle?"
      * "$y\\,y'' + (y')^2 + 1 = 0$"
      - "$y'' = 0$"
      worked {
${ladder}
      }
    }`;
    const climb = steps('x^2 + y^2 = 1', "x + y\\,y' = 0", "y\\,y'' + (y')^2 + 1 = 0");
    expect(codes(quiz(climb))).not.toContain('V_STUCK_LEAKS_EARLY');
    expect(codes(quiz(climb))).not.toContain('V_STUCK_NO_ANSWER');
    expect(codes(quiz(steps('x^2 + y^2 = 1', "x + y\\,y' = 0", 'b')))).toContain(
      'V_STUCK_NO_ANSWER'
    );
  });

  it('reads a fraction either way it is written', () => {
    const quiz = `    quiz {
      ask "Half of one?"
      * "$\\\\dfrac{1}{2}$"
      - "$2$"
      worked {
${steps('a', 'b', 'x = \\\\frac{1}{2}')}
      }
    }`;
    expect(codes(quiz)).not.toContain('V_STUCK_NO_ANSWER');
  });

  it('leaves alone a quiz answer that is a word, which it cannot read', () => {
    const quiz = `    quiz {
      ask "Which?"
      * "zero"
      - "one"
      worked {
${steps('a', 'b', 'c')}
      }
    }`;
    expect(codes(quiz)).not.toContain('V_STUCK_NO_ANSWER');
  });

  it('holds the ladder text to the same voice as the rest', () => {
    const ladder = CLIMB.replace('y\' = 3x^2"', 'y\' = 3x^2" { why: "Power rule — obviously" }');
    expect(codes(numeric(ladder))).toEqual(
      expect.arrayContaining(['V_EM_DASH', 'V_BANNED_PHRASE'])
    );
  });
});
