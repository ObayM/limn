import { describe, it, expect } from 'vitest';
import { compileLesson } from '@/engine/lang';
import { lessonSchema } from '@/engine/ir/lesson';
import { checkStandard } from '@/engine/standard';
import { verifyLesson, isBlocking } from '@/engine/verify';

const lesson = (body: string) => lessonSchema.parse(compileLesson(`lesson "L" {\n${body}\n}`));
const codes = (body: string) => checkStandard(lesson(body)).map((f) => f.code);

const quizSlide = (id: string, extra = '') => `  slide "${id}" {
    id: "${id}"
${extra}
    quiz {
      ask "q"
      * "a"
      - "b"
    }
  }`;

describe('goals', () => {
  const goalSlide = (init: number, step = ', step: 0.1') => `  slide "g" { id: "g"
    scene plane {
      x: [0, 1]
      y: [0, 1]
      param h = ${init} { range: [0, 1]${step} }
      slider h
    }
    goal "Make h small" { when: h < 0.1 }
  }`;

  it('flags a goal that is already met when the slide loads, as a blocking error', () => {
    const found = checkStandard(lesson(goalSlide(0.05)));
    const met = found.find((f) => f.code === 'V_GOAL_MET_AT_LOAD')!;
    expect(met).toBeTruthy();
    expect(isBlocking(met)).toBe(true);
  });

  it('leaves a goal that needs work alone', () => {
    expect(codes(goalSlide(0.9))).not.toContain('V_GOAL_MET_AT_LOAD');
  });

  it('warns on == against a param with no step', () => {
    const body = `  slide "g" { id: "g"
    scene plane {
      x: [0, 1]
      y: [0, 1]
      param h = 1 { range: [0, 1] }
      slider h
    }
    goal "Make h exactly a half" { when: h == 0.5 }
  }`;
    expect(codes(body)).toContain('V_GOAL_FLOAT_EQ');
    expect(codes(body.replace('range: [0, 1] }', 'range: [0, 1], step: 0.1 }'))).not.toContain(
      'V_GOAL_FLOAT_EQ'
    );
  });
});

describe('something to do', () => {
  it('flags an interactive scene with no goal or exercise', () => {
    expect(
      codes(`  slide "s" { id: "s"
    scene plane {
      x: [0, 1]
      y: [0, 1]
      param h = 1 { range: [0, 1] }
      slider h
    }
  }`)
    ).toContain('V_SCENE_NO_TASK');
  });

  it('counts a draggable point3 as something to drag', () => {
    const body = `  slide "s" { id: "s"
    scene space3 {
      x: [0, 4]
      y: [0, 4]
      z: [0, 4]
      alt: "a point to move"
      param a = 1 { range: [0, 4] }
      param c = 1 { range: [0, 4] }
      point3 P = (a, 1, c) { drag: xz -> (a, c), snap: 1 }
    }
  }`;
    expect(codes(body)).toContain('V_SCENE_NO_TASK');
    const goal = body.replace('    }\n  }', '    }\n    goal "Lift it to 3" { when: c == 3 }\n  }');
    expect(codes(goal)).not.toContain('V_SCENE_NO_TASK');
    expect(codes(goal)).not.toContain('V_GOAL_FLOAT_EQ');
  });

  it('flags a reading-only slide on the main path', () => {
    expect(codes(`  slide "s" { id: "s"\n    > Just words.\n  }`)).toContain('V_SLIDE_NO_ACTION');
  });

  it('is happy with a slide that asks something', () => {
    expect(codes(quizSlide('q'))).toEqual([]);
  });
});

describe('answer on screen', () => {
  it('flags a numeric answer already written in the prose', () => {
    expect(
      codes(`  slide "s" { id: "s"
    > The answer is 12, obviously enough.
    numeric {
      ask "What is 3 times 4?"
      answer: 12
    }
  }`)
    ).toContain('V_ANSWER_ON_SCREEN');
  });

  it('flags a readout that shows the answer at load', () => {
    expect(
      codes(`  slide "s" { id: "s"
    scene plane {
      x: [0, 1]
      y: [0, 1]
      param h = 0.5 { range: [0, 1], step: 0.1 }
      label at (0.5, 0.5) = "slope = \${2 * 3}"
    }
    numeric {
      ask "What is the slope?"
      answer: 6
    }
  }`)
    ).toContain('V_ANSWER_ON_SCREEN');
  });

  it('flags a 3D readout that shows the answer at load', () => {
    expect(
      codes(`  slide "s" { id: "s"
    scene space3 {
      x: [-4, 4]
      y: [-4, 4]
      z: [-4, 4]
      label3 at (0, 0, 1) = "length = \${3 * 4}"
    }
    numeric {
      ask "How long is the green arrow?"
      answer: 12
    }
  }`)
    ).toContain('V_ANSWER_ON_SCREEN');
  });

  describe('a number in a label with a unit', () => {
    const esc = (t: string) => t.replace(/\\/g, '\\\\');
    const slideWith = (label: string, unit = 'A') => `  slide "s" { id: "s"
    scene plane {
      x: [0, 1]
      y: [0, 1]
      label at (0.5, 0.5) = "${esc(label)}"
    }
    numeric {
      ask "What current flows?"
      answer: 0.5
      unit: "${esc(unit)}"
    }
  }`;

    it('is a given when its unit differs from the answer unit', () => {
      expect(codes(slideWith('0.5 Ω'))).not.toContain('V_ANSWER_ON_SCREEN');
      expect(codes(slideWith('R = $0.5\\,\\Omega$'))).not.toContain('V_ANSWER_ON_SCREEN');
      expect(codes(slideWith('0.5 \\text{ V}'))).not.toContain('V_ANSWER_ON_SCREEN');
    });

    it('is the answer when its unit matches, however it is spelled', () => {
      expect(codes(slideWith('0.5 A'))).toContain('V_ANSWER_ON_SCREEN');
      expect(codes(slideWith('I = $0.5\\,\\text{A}$'))).toContain('V_ANSWER_ON_SCREEN');
      expect(codes(slideWith('0.5 Ω', '\\Omega'))).toContain('V_ANSWER_ON_SCREEN');
      expect(codes(slideWith('0.5 \\Omega', 'Ω'))).toContain('V_ANSWER_ON_SCREEN');
    });

    it('is the answer when it has no unit', () => {
      expect(codes(slideWith('0.5'))).toContain('V_ANSWER_ON_SCREEN');
      expect(codes(slideWith('I = 0.5'))).toContain('V_ANSWER_ON_SCREEN');
    });

    it('behaves as before when the exercise has no unit', () => {
      const bare = slideWith('0.5 Ω').replace('      unit: "A"\n', '');
      expect(codes(bare)).toContain('V_ANSWER_ON_SCREEN');
    });
  });

  it('ignores exponents that happen to match', () => {
    expect(
      codes(`  slide "s" { id: "s"
    > Differentiate $x^2$ at a point.
    numeric {
      ask "What is the derivative of x squared at 1?"
      answer: 2
    }
  }`)
    ).not.toContain('V_ANSWER_ON_SCREEN');
  });
});

describe('voice', () => {
  it('flags em dashes and banned phrases', () => {
    const found = codes(quizSlide('q', '    > Clearly this is it — done.'));
    expect(found).toContain('V_EM_DASH');
    expect(found).toContain('V_BANNED_PHRASE');
  });
});

describe('beats', () => {
  it('stays quiet for lessons that do not use beat:', () => {
    expect(codes(quizSlide('a'))).toEqual([]);
  });

  it('warns about a lesson with no trap or transfer', () => {
    const found = codes(
      [quizSlide('a', '    beat: hook'), quizSlide('b', '    beat: explore')].join('\n')
    );
    expect(found).toContain('V_BEAT_NO_TRAP');
    expect(found).toContain('V_BEAT_NO_TRANSFER');
  });

  it('warns when the symbols are named before any explore', () => {
    const found = codes(
      [
        quizSlide('a', '    beat: name'),
        quizSlide('b', '    beat: explore'),
        quizSlide('c', '    beat: trap'),
        quizSlide('d', '    beat: transfer'),
      ].join('\n')
    );
    expect(found).toEqual(['V_BEAT_NAME_FIRST']);
  });

  it('refuses an unknown beat', () => {
    expect(() => lesson(quizSlide('a', '    beat: hoook'))).toThrow(/did you mean "hook"/);
  });
});

describe('banks', () => {
  const bank = (body: string) =>
    checkStandard(
      lessonSchema.parse(compileLesson(`lesson "B" {\n  kind: "bank"\n${body}\n}`))
    ).map((f) => f.code);

  it('skips the beat checks, a bank is practice and has no story to tell', () => {
    expect(bank(quizSlide('a', '    beat: name\n    skill: "s"'))).toEqual([]);
  });
});

describe('verifyLesson', () => {
  it('keeps the standard as warnings, which never block a publish', () => {
    const found = verifyLesson(lesson(`  slide "s" { id: "s"\n    > Just words.\n  }`));
    expect(found.every((f) => !isBlocking(f))).toBe(true);
  });
});

describe('show me', () => {
  const body = (to: number) => `  slide "g" { id: "g"
    scene plane {
      x: [0, 1]
      y: [0, 1]
      param h = 1 { range: [0, 1], step: 0.001 }
      slider h
    }
    goal "Get h below 0.01" { when: h < 0.01, hints: ["left"], showme: { h: ${to} } }
  }`;

  it('flags a show me that does not meet its goal', () => {
    expect(codes(body(0.5))).toContain('V_SHOWME_MISSES');
    expect(codes(body(0.001))).not.toContain('V_SHOWME_MISSES');
  });

  it('refuses a show me on state that does not exist', () => {
    expect(() => lesson(body(0.5).replace('showme: { h:', 'showme: { hh:'))).toThrow(
      /showme: "hh" is not defined here/
    );
  });

  it('refuses hint and hints together', () => {
    expect(() => lesson(body(0.5).replace('hints: ["left"]', 'hint: "a", hints: ["b"]'))).toThrow(
      /not both/
    );
  });
});

describe('scene alt', () => {
  const body = (alt: string) => `  slide "s" { id: "s"
    scene plane {
      x: [0, 1]
      y: [0, 1]
${alt}      param h = 1 { range: [0, 1], step: 0.1 }
      slider h
    }
    goal "Make h small" { when: h < 0.5 }
  }`;

  it('asks for alt text on a main-path scene', () => {
    expect(codes(body(''))).toContain('V_SCENE_NO_ALT');
    expect(codes(body('      alt: "A slider for h."\n'))).not.toContain('V_SCENE_NO_ALT');
  });

  it('puts the alt text on the rendered scene', () => {
    const l = lesson(body('      alt: "A slider for h."\n'));
    expect(l.slides[0].scene!.space.alt).toBe('A slider for h.');
  });
});

describe('a filled value that could change the shape of the text', () => {
  const after = (prose: string) => `  slide "q" {
    id: "q"
    numeric {
      ask "How many?"
      answer: 3
    }
  }
  slide "r" {
    id: "r"
${prose}
  }`;

  it('flags a value at the start of a line, which 3. would turn into a list', () => {
    const found = checkStandard(lesson(after('    > ${answer("q")}. Right, that is the count.')));
    const hit = found.find((f) => f.code === 'V_FILL_LINE_START')!;
    expect(hit).toMatchObject({ slideId: 'r', severity: 'warning' });
  });

  it('flags one in a callout too', () => {
    expect(codes(after('    tip {\n      > ${answer("q")} is the count.\n    }'))).toContain(
      'V_FILL_LINE_START'
    );
  });

  it('flags a value inside a table row, where a pipe in it would add a column', () => {
    expect(
      codes(after('    > | you said | count |\n    > |---|---|\n    > | ${answer("q")} | $3$ |'))
    ).toContain('V_FILL_IN_TABLE');
  });

  it('leaves a value inside a sentence or a list item alone', () => {
    const found = codes(after('    > You said ${answer("q")}.\n    > - and ${answer("q")} it is'));
    expect(found).not.toContain('V_FILL_LINE_START');
    expect(found).not.toContain('V_FILL_IN_TABLE');
  });
});
