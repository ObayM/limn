import { describe, it, expect } from 'vitest';
import { compileLesson } from '@/engine/lang';
import { lessonSchema } from '@/engine/ir/lesson';
import { wrongBranch } from '@/engine/runtime/flow';
import { exercises } from '../src/components/lesson/exercises';
import { holds, isReached, reachMissHit } from '@/engine/checks/reach';

const BOXES = `    scene plane {
      x: [0, 6]
      y: [0, 2]
      param n = 0 { range: [0, 8], step: 1 }
      bool lit = false
      label at (1, 1) = "electrons \${n}"
      stepper n { step: 1 }
      toggle lit { label: "light" }
    }`;

const BEATS = `    scene plane {
      x: [0, 6]
      y: [0, 2]
      param n = 0 { range: [0, 8], step: 1 }
      stepper n { step: 1 }
      step "one" { set: { n: 1 } }
      step "two" { set: { n: 2 } }
      step "three" { set: { n: 3 } }
    }`;

const lessonOf = (body: string) =>
  lessonSchema.parse(
    compileLesson(
      `lesson "L" {\n  slide "s" {\n    id: "s"\n${body}\n  }\n  slide "Back" {\n    id: "back"\n    hidden: true\n    > Count the boxes again.\n  }\n}`
    )
  );
const exOf = (body: string) => lessonOf(body).slides[0].exercise as any;
const reach = (...lines: string[]) =>
  `    reach {\n      ask "Step until every 3d box holds one electron."\n${lines.map((l) => `      ${l}`).join('\n')}\n    }`;
const errorOf = (body: string) => {
  try {
    lessonOf(body);
  } catch (e) {
    return (e as Error).message;
  }
  throw new Error('compiled');
};

const bare = (body: string) => errorOf(body).replace(/^line \d+: /, '');

const EXAMPLE = reach(
  'goal: { n: 5 }',
  'miss { n: 6 } "The sixth one pairs up. Each box takes one first."',
  'miss { n: [0, 4] } "Some boxes are still empty."',
  'hint "Count the empty boxes."',
  'skill: "Fe3+ in boxes"'
);

describe('reach compile', () => {
  it('compiles the example to the IR', () => {
    expect(exOf(`${BOXES}\n${EXAMPLE}`)).toEqual({
      kind: 'reach',
      prompt: 'Step until every 3d box holds one electron.',
      goal: { n: 5 },
      misses: [
        { when: { n: 6 }, why: 'The sixth one pairs up. Each box takes one first.' },
        { when: { n: [0, 4] }, why: 'Some boxes are still empty.' },
      ],
      hints: ['Count the empty boxes.'],
      skill: 'Fe3+ in boxes',
    });
  });

  it('takes bools, ranges, negatives and several names at once', () => {
    const ex = exOf(
      `    scene plane {\n      x: [0, 6]\n      y: [0, 2]\n      param t = 0 { range: [-5, 5] }\n      bool lit = false\n      slider t\n      toggle lit\n    }\n${reach('goal: { t: [-2.5, -1], lit: true }', '! "Cold and lit."')}`
    );
    expect(ex.goal).toEqual({ t: [-2.5, -1], lit: true });
    expect(ex.explanation).toBe('Cold and lit.');
  });

  it('takes step as a key, 1-based', () => {
    const ex = exOf(`${BEATS}\n${reach('goal: { step: 3 }', 'miss { step: 2 } "Not yet."')}`);
    expect(ex.goal).toEqual({ step: 3 });
    expect(ex.misses[0].when).toEqual({ step: 2 });
  });

  it('keeps a detour on a miss and sends the learner there', () => {
    const lesson = lessonOf(
      `${BOXES}\n${reach('goal: { n: 5 }', 'miss { n: 6 } "Pairs up." -> "back" retry', 'onwrong: "back"')}`
    );
    expect((lesson.slides[0].exercise as any).misses[0].onwrong).toEqual({
      slide: 'back',
      retry: true,
    });
    expect(wrongBranch(lesson.slides[0], { n: 6 })).toEqual({ slideId: 'back', retry: true });
    expect(wrongBranch(lesson.slides[0], { n: 2 })).toEqual({ slideId: 'back', retry: false });
  });

  it('lands a step that is not a whole number from the minimum', () => {
    const ex = exOf(
      `    scene plane {\n      x: [0, 6]\n      y: [0, 2]\n      param a = 0.5 { range: [0.5, 2], step: 0.1 }\n      stepper a\n    }\n${reach('goal: { a: 1.3 }')}`
    );
    expect(ex.goal).toEqual({ a: 1.3 });
  });

  it('needs an ask and a goal', () => {
    expect(errorOf(`${BOXES}\n    reach {\n      goal: { n: 5 }\n    }`)).toMatch(
      /reach needs an ask/
    );
    expect(errorOf(`${BOXES}\n${reach('hint "x"')}`)).toMatch(
      /reach needs a goal: .*\{ name: value/
    );
  });

  it('names the words it takes on a stray line', () => {
    expect(errorOf(`${BOXES}\n${reach('gaol: { n: 5 }')}`)).toMatch(
      /unexpected "gaol" in reach — did you mean "goal"\?/
    );
  });

  it('refuses a goal that is not a dict of values', () => {
    expect(errorOf(`${BOXES}\n${reach('goal: 5')}`)).toMatch(/goal takes the state to reach/);
    expect(errorOf(`${BOXES}\n${reach('goal: { n: "five" }')}`)).toMatch(
      /goal "n" takes a number, a bool or a range/
    );
    expect(errorOf(`${BOXES}\n${reach('goal: { n: [1, 2, 3] }')}`)).toMatch(
      /a range is two numbers/
    );
    expect(errorOf(`${BOXES}\n${reach('goal: { n: [4, 2] }')}`)).toMatch(/runs backwards/);
    expect(errorOf(`${BOXES}\n${reach('goal: { n: 1, n: 2 }')}`)).toMatch(/names "n" twice/);
  });

  it('1. needs a scene on the slide', () => {
    expect(bare(reach('goal: { n: 5 }'))).toBe(
      "reach asks the learner to move the slide's scene into a target state, and this slide has none. Put a scene with a param, a bool or steps in it on the same slide"
    );
  });

  it('2. names the state a goal or miss key can be', () => {
    expect(bare(`${BOXES}\n${reach('goal: { m: 5 }')}`)).toBe(
      'goal "m" is not a number param or bool of this slide\'s scene. Its names are n, lit'
    );
    expect(errorOf(`${BOXES}\n${reach('goal: { lt: true }')}`)).toMatch(
      /did you mean "lit"\?\. Its names are n, lit/
    );
    expect(errorOf(`${BOXES}\n${reach('goal: { n: 5 }', 'miss { nn: 6 } "x"')}`)).toMatch(
      /miss "nn" is not .*did you mean "n"\?/
    );
  });

  it('2. allows step only when the scene has steps', () => {
    expect(errorOf(`${BOXES}\n${reach('goal: { step: 2 }')}`)).toMatch(
      /step needs the scene to have step "..." \{ ... \} beats/
    );
    expect(errorOf(`${BEATS}\n${reach('goal: { stp: 2 }')}`)).toMatch(
      /did you mean "step"\?\. Its names are n, step/
    );
  });

  it('2. says a choice or a clock cannot be reached', () => {
    expect(
      errorOf(
        `    scene plane {\n      x: [0, 6]\n      y: [0, 2]\n      choice c = "a" { options: ["a", "b"] }\n      param n = 0 { range: [0, 3], step: 1 }\n      stepper n\n    }\n${reach('goal: { c: 1 }')}`
      )
    ).toMatch(/goal "c" is a choice, and reach takes number params and bools/);
    expect(
      errorOf(
        `    scene plane {\n      x: [0, 6]\n      y: [0, 2]\n      param ph = 0 { clock: 1 }\n      param n = 0 { range: [0, 3], step: 1 }\n      stepper n\n    }\n${reach('goal: { ph: 1 }')}`
      )
    ).toMatch(/goal "ph" is a clock that moves on its own/);
  });

  it('3. fits the value to the kind of name', () => {
    expect(bare(`${BOXES}\n${reach('goal: { n: true }')}`)).toBe(
      'goal "n" is a number param, so give it a number or a range [lo, hi], not true or false'
    );
    expect(bare(`${BOXES}\n${reach('goal: { lit: 1 }')}`)).toBe(
      'goal "lit" is a bool, so give it true or false'
    );
    expect(errorOf(`${BOXES}\n${reach('goal: { lit: [0, 1] }')}`)).toMatch(/is a bool/);
    expect(errorOf(`${BOXES}\n${reach('goal: { n: 5 }', 'miss { lit: 3 } "x"')}`)).toMatch(
      /miss "lit" is a bool/
    );
  });

  it('3. takes a whole step number within the steps', () => {
    const msg = 'goal step takes a whole step number from 1 to 3 (the scene has 3 steps), not ';
    expect(bare(`${BEATS}\n${reach('goal: { step: 4 }')}`)).toBe(`${msg}4`);
    expect(bare(`${BEATS}\n${reach('goal: { step: 0 }')}`)).toBe(`${msg}0`);
    expect(bare(`${BEATS}\n${reach('goal: { step: 1.5 }')}`)).toBe(`${msg}1.5`);
    expect(bare(`${BEATS}\n${reach('goal: { step: [1, 2] }')}`)).toBe(`${msg}[1,2]`);
    expect(bare(`${BEATS}\n${reach('goal: { step: true }')}`)).toBe(`${msg}true`);
  });

  it('4. keeps a number goal inside the range', () => {
    expect(bare(`${BOXES}\n${reach('goal: { n: 9 }')}`)).toBe(
      'goal "n": 9 is outside the param\'s range [0, 8], so the learner can never get there. Pick a value inside the range'
    );
    expect(bare(`${BOXES}\n${reach('goal: { n: [9, 12] }')}`)).toBe(
      'goal "n": [9,12] is outside the param\'s range [0, 8], so the learner can never get there. Pick a value inside the range'
    );
    expect(exOf(`${BOXES}\n${reach('goal: { n: [6, 12] }')}`).goal).toEqual({ n: [6, 12] });
  });

  it('5. needs a number the param can land on', () => {
    expect(bare(`${BOXES}\n${reach('goal: { n: 2.5 }')}`)).toBe(
      'goal "n": 2.5 can\'t be landed on. n moves in steps of 1 from 0, so the nearest values are 2 and 3. Ask for one of those, or a range like n: [2, 3]'
    );
    expect(
      errorOf(
        `    scene plane {\n      x: [0, 6]\n      y: [0, 2]\n      param w = 1 { range: [1, 10], step: 3 }\n      stepper w\n    }\n${reach('goal: { w: 9.5 }')}`
      )
    ).toMatch(/nearest values are 7 and 10\. Ask for one of those, or a range like w: \[7, 10\]/);
    expect(
      errorOf(
        `    scene plane {\n      x: [0, 6]\n      y: [0, 2]\n      param w = 0 { range: [0, 8], step: 3 }\n      stepper w\n    }\n${reach('goal: { w: 8 }')}`
      )
    ).toMatch(/the nearest values are 6\./);
  });

  it('5. takes a range, and an exact number only with a step', () => {
    expect(
      bare(
        `    scene plane {\n      x: [0, 6]\n      y: [0, 2]\n      param h = 1 { range: [0, 6] }\n      slider h\n    }\n${reach('goal: { h: 4 }')}`
      )
    ).toBe(
      'goal "h": 4 can\'t be hit exactly, because h has no step and the learner lands anywhere in its range. Ask for a range like h: [3, 5], or give the param a step (param h = 1 { range: [0, 6], step: 1 })'
    );
    expect(
      exOf(
        `    scene plane {\n      x: [0, 6]\n      y: [0, 2]\n      param h = 1 { range: [0, 6] }\n      slider h\n    }\n${reach('goal: { h: [3.5, 4.5] }')}`
      ).goal
    ).toEqual({ h: [3.5, 4.5] });
  });

  it('6. refuses a goal that already holds when the scene starts', () => {
    expect(bare(`${BOXES}\n${reach('goal: { n: 0 }')}`)).toBe(
      'the goal already holds when the scene starts (n = 0, lit = false), so the learner would be right before touching anything. Change the goal, or start the scene somewhere else'
    );
    expect(errorOf(`${BOXES}\n${reach('goal: { n: [0, 2], lit: false }')}`)).toMatch(
      /already holds when the scene starts/
    );
    expect(errorOf(`${BEATS}\n${reach('goal: { step: 1 }')}`)).toMatch(/already holds when the scene starts/);
    expect(exOf(`${BOXES}\n${reach('goal: { n: 0, lit: true }')}`).goal).toEqual({
      n: 0,
      lit: true,
    });
  });

  it('reports the line of the goal', () => {
    try {
      lessonOf(`${BOXES}\n${reach('goal: { n: 9 }')}`);
    } catch (e) {
      expect((e as Error).message).toMatch(/line \d+/i);
      return;
    }
    throw new Error('compiled');
  });
});

describe('reach runtime', () => {
  it('holds when every entry matches', () => {
    expect(holds({ n: 5, lit: true }, { n: 5, lit: true })).toBe(true);
    expect(holds({ n: 5, lit: true }, { n: 5, lit: false })).toBe(false);
    expect(holds({ n: 5 }, { n: 4 })).toBe(false);
  });

  it('takes a range as inclusive', () => {
    expect(holds({ n: [2, 4] }, { n: 2 })).toBe(true);
    expect(holds({ n: [2, 4] }, { n: 4 })).toBe(true);
    expect(holds({ n: [2, 4] }, { n: 4.01 })).toBe(false);
    expect(holds({ n: [2, 4] }, { n: 1.99 })).toBe(false);
  });

  it('never matches a missing key or a value of the wrong kind', () => {
    expect(holds({ n: 5 }, {})).toBe(false);
    expect(holds({ n: [0, 9] }, { lit: true })).toBe(false);
    expect(holds({ lit: false }, {})).toBe(false);
    expect(holds({ n: 1 }, { n: true })).toBe(false);
    expect(holds({ lit: true }, { lit: 1 })).toBe(false);
  });

  it('forgives float noise', () => {
    expect(holds({ n: 0.3 }, { n: 0.1 * 3 })).toBe(true);
    expect(0.1 * 3).not.toBe(0.3);
    expect(holds({ n: 1000 }, { n: 1000 + 1e-4 })).toBe(true);
    expect(holds({ n: 0.3 }, { n: 0.31 })).toBe(false);
  });

  it('reads step as the 1-based step number', () => {
    expect(holds({ step: 3, n: 3 }, { step: 3, n: 3 })).toBe(true);
    expect(holds({ step: 3 }, { n: 3 })).toBe(false);
  });

  const ex = exOf(`${BOXES}\n${EXAMPLE}`);

  it('reaches the goal and finds the misses hit', () => {
    expect(isReached(ex, { n: 5, lit: false })).toBe(true);
    expect(isReached(ex, { n: 6, lit: false })).toBe(false);
    const hit = reachMissHit(ex, { n: 6, lit: false });
    expect(ex.misses.filter(hit).map((m: any) => m.why)).toEqual([
      'The sixth one pairs up. Each box takes one first.',
    ]);
    const low = reachMissHit(ex, { n: 0.1 * 3 + 1 });
    expect(ex.misses.filter(low).map((m: any) => m.why)).toEqual(['Some boxes are still empty.']);
  });

  it('drives the registry', () => {
    const slide = lessonOf(`${BOXES}\n${EXAMPLE}`).slides[0];
    const r = exercises.reach;
    const start = r.initial(slide);
    expect(start).toEqual({ n: 0, lit: false });
    expect(r.isComplete(slide, start)).toBe(true);
    expect(r.check(slide, start)).toBe(false);
    expect(r.check(slide, r.solution(slide))).toBe(true);
    expect(r.trace(slide, { n: 6, lit: false })).toEqual({ miss: '0' });
    expect(r.trace(slide, { n: 2, lit: false })).toEqual({ miss: '1' });
    expect(r.trace(slide, { n: 5, lit: false })).toEqual({});
  });

  it('starts a scene with steps before the first one, and solves a range at its middle', () => {
    const slide = lessonOf(`${BEATS}\n${reach('goal: { n: [2, 4], step: 3 }')}`).slides[0];
    const r = exercises.reach;
    expect(r.initial(slide)).toEqual({ n: 0, step: 1 });
    expect(r.solution(slide)).toEqual({ n: 3, step: 3 });
    expect(r.check(slide, r.solution(slide))).toBe(true);
  });
});
