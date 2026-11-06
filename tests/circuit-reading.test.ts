import { describe, it, expect } from 'vitest';
import { compileLesson } from '@/engine/lang';
import { lessonSchema } from '@/engine/ir/lesson';
import { verifyLesson, isBlocking } from '@/engine/verify';

const CIRCUIT = `    scene circuit {
      x: [-1, 9]
      y: [-1, 5]
      param R = 4 { range: [1, 10] }
      battery B = (0, 0) -> (0, 4) { emf: 12 }
      wire (0, 4) -> (4, 4)
      resistor R1 = (4, 4) -> (8, 4) { ohm: R }
      lamp L = (8, 4) -> (8, 0) { ohm: 2 }
      wire (8, 0) -> (0, 0)
    }`;

const slide = (scene: string, exercise: string) =>
  `lesson "L" {\n  slide "s" {\n    id: "s1"\n${scene}\n${exercise}\n  }\n}`;

const quiz = (reading: string, opts: string) => `    quiz {
      ask "How much current flows?"
      reading: ${reading}
${opts}
    }`;

const parse = (src: string) => lessonSchema.parse(compileLesson(src));
const findings = (src: string) =>
  verifyLesson(parse(src))
    .filter(isBlocking)
    .filter((f) => f.code === 'V_CIRCUIT_VALUE');

describe('reading: and value:', () => {
  it('a quiz option carries its value and the exercise its reading', () => {
    const ir = parse(
      slide(
        CIRCUIT,
        quiz(
          'I_L',
          '      * "2 A" { value: 2 }\n      - "3 A" { value: 6 / 2, why: "no" }\n      - "no number"'
        )
      )
    );
    const ex = ir.slides[0].exercise;
    if (ex?.kind !== 'quiz') throw new Error('quiz');
    expect(ex.options.map((o) => o.value)).toEqual([2, 3, undefined]);
    expect(ex.reading).toEqual({ k: 'id', name: 'I_L' });
  });

  it('a numeric exercise takes a reading too', () => {
    const ir = parse(
      slide(
        CIRCUIT,
        '    numeric {\n      ask "Volts across R1?"\n      reading: V_R1\n      answer: 8\n      tolerance: 0.1\n    }'
      )
    );
    expect(ir.slides[0].exercise).toMatchObject({ kind: 'numeric', reading: { k: 'id' } });
  });

  it('refuses a reading on a slide with no circuit', () => {
    const plane = '    scene plane {\n      x: [0, 1]\n      y: [0, 1]\n    }';
    expect(() => compileLesson(slide(plane, quiz('1', '      * "a"\n      - "b"')))).toThrow(
      /reading: needs a scene circuit/
    );
  });

  it('refuses a reading name the circuit does not have', () => {
    expect(() =>
      compileLesson(slide(CIRCUIT, quiz('I_Q', '      * "a" { value: 1 }\n      - "b"')))
    ).toThrow(/"I_Q" is not defined here/);
  });

  it('refuses a reading on another exercise kind, and a value with no reading', () => {
    expect(() =>
      compileLesson(
        slide(
          CIRCUIT,
          '    order {\n      ask "o"\n      reading: I_L\n      item "a"\n      item "b"\n    }'
        )
      )
    ).toThrow(/reading: only works on a quiz or a numeric/);
    expect(() =>
      compileLesson(
        slide(CIRCUIT, '    quiz {\n      ask "q"\n      * "a" { value: 1 }\n      - "b"\n    }')
      )
    ).toThrow(/value: on an option only means something next to reading:/);
  });
});

describe('V_CIRCUIT_VALUE', () => {
  it('passes a quiz whose correct value matches the circuit', () => {
    expect(
      findings(
        slide(
          CIRCUIT,
          quiz('I_L', '      * "2 A" { value: 2.005 }\n      - "3 A" { value: 3 }\n      - "4 A"')
        )
      )
    ).toEqual([]);
  });

  it('flags a correct option that is off the reading, and says what the circuit reads', () => {
    const [f] = findings(
      slide(CIRCUIT, quiz('I_L', '      * "3 A" { value: 3 }\n      - "2 A" { value: 2 }'))
    );
    expect(f.message).toContain('reads 2');
  });

  it('flags a correct option with no value', () => {
    const [f] = findings(slide(CIRCUIT, quiz('I_L', '      * "2 A"\n      - "3 A" { value: 3 }')));
    expect(f.message).toContain('no value');
  });

  it('flags a wrong option that also matches', () => {
    const [f] = findings(
      slide(CIRCUIT, quiz('I_L', '      * "2 A" { value: 2 }\n      - "2.0 amps" { value: 2.0 }'))
    );
    expect(f.message).toContain('"2.0 amps"');
  });

  it('reads params, so a mistyped key is caught', () => {
    const wrong = slide(
      CIRCUIT,
      '    numeric {\n      ask "Req?"\n      reading: Req\n      answer: 8\n      tolerance: 0.01\n    }'
    );
    expect(findings(wrong)).toHaveLength(1);
    const right = wrong.replace('answer: 8', 'answer: 6');
    expect(findings(right)).toEqual([]);
  });

  it('uses the exercise tolerance for a numeric', () => {
    const ex = (tol: number) =>
      slide(
        CIRCUIT,
        `    numeric {\n      ask "V?"\n      reading: V_R1\n      answer: 8.3\n      tolerance: ${tol}\n    }`
      );
    expect(findings(ex(0.5))).toEqual([]);
    expect(findings(ex(0.1))).toHaveLength(1);
  });
});

describe('Req on a still figure', () => {
  const still = (extra = '') => `    scene circuit {
      x: [-1, 9]
      y: [-1, 5]
      battery B = (0, 0) -> (0, 4) { emf: 0 }
      resistor R1 = (0, 4) -> (4, 4) { ohm: 2 }
      resistor R2 = (4, 4) -> (8, 4) { ohm: 3 }
      wire (8, 4) -> (8, 0)
      ${extra || 'wire (8, 0) -> (0, 0)'}
    }`;
  const numeric = (answer: number) =>
    `    numeric {\n      ask "Req?"\n      reading: Req\n      answer: ${answer}\n      tolerance: 0.01\n    }`;

  it('reads the equivalent resistance when the battery has no emf', () => {
    expect(findings(slide(still(), numeric(5)))).toEqual([]);
    expect(findings(slide(still(), numeric(6)))).toHaveLength(1);
  });

  it('keeps Infinity on an open circuit', () => {
    const [f] = findings(slide(still('switch S = (8, 0) -> (0, 0) { closed: false }'), numeric(5)));
    expect(f.message).toContain('Infinity');
  });
});

describe('reading: ... at { }', () => {
  const lab = `    scene circuit {
      x: [-1, 9]
      y: [-1, 5]
      bool k = false
      param R = 4 { range: [1, 10] }
      choice mode = "low" { options: ["low", "high"] }
      battery B = (0, 0) -> (0, 4) { emf: 12 }
      switch K = (0, 4) -> (4, 4) { closed: k }
      wire (4, 4) -> (8, 4)
      resistor R1 = (8, 4) -> (8, 0) { ohm: R }
      wire (8, 0) -> (0, 0)
    }`;
  const numeric = (reading: string, answer: number) =>
    slide(
      lab,
      `    numeric {\n      ask "Current?"\n      reading: ${reading}\n      answer: ${answer}\n      tolerance: 0.01\n    }`
    );

  it('keeps the overrides on the exercise', () => {
    const ex = parse(numeric('I_R1 at { k: true, R: 2 }', 6)).slides[0].exercise;
    expect(ex).toMatchObject({ kind: 'numeric', readingAt: { k: true, R: 2 } });
  });

  it('solves the circuit in the changed state', () => {
    expect(findings(numeric('I_R1', 0))).toEqual([]);
    expect(findings(numeric('I_R1 at { k: true }', 3))).toEqual([]);
    expect(findings(numeric('I_R1 at { k: true, R: 2 }', 6))).toEqual([]);
  });

  it('flags a wrong answer for the after state', () => {
    const [f] = findings(numeric('I_R1 at { k: true }', 0));
    expect(f.message).toContain('the circuit reads 3');
  });

  it('refuses a name that is not state', () => {
    expect(() => compileLesson(numeric('I_R1 at { kk: true }', 3))).toThrow(
      /at \{ kk \} is not defined here.*k/
    );
  });

  it('refuses a value of the wrong type', () => {
    expect(() => compileLesson(numeric('I_R1 at { k: 5 }', 3))).toThrow(/at \{ k \} is a boolean/);
    expect(() => compileLesson(numeric('I_R1 at { R: true }', 3))).toThrow(
      /at \{ R \} is a number/
    );
    expect(() => compileLesson(numeric('I_R1 at { mode: "mid" }', 3))).toThrow(/no option "mid"/);
    expect(() => compileLesson(numeric('I_R1 at { mode: 1 }', 3))).toThrow(
      /at \{ mode \} is a choice/
    );
  });

  it('takes a quiz too', () => {
    expect(
      findings(
        slide(
          lab,
          quiz('I_R1 at { k: true }', '      * "3 A" { value: 3 }\n      - "0 A" { value: 0 }')
        )
      )
    ).toEqual([]);
  });
});
