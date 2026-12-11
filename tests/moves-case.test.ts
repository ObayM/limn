import { describe, it, expect } from 'vitest';
import { compileLesson } from '@/engine/lang';
import { lessonSchema } from '@/engine/ir/lesson';
import { movesSceneSet } from '@/engine/checks/moves';

const SCENE = `    scene plane {
      x: [0, 10]
      y: [0, 2]
      axes: false
      param hr = 118
      bool faint = false
      choice tone = "pink" { options: ["pink", "pale"] }
      label at (1, 1) = "Pulse \${hr}"
      label at (6, 1) = "She feels faint" { show: faint }
    }`;

const MOVES = `    moves {
      ask "What do you do?"
      from "Fundus soft."
      move "The fundus firms." {
        * "Massage the fundus" { set: { hr: 110 } }
        - "Walk her to the bathroom" { why: "She is losing blood.", then: "She feels faint as she stands.", set: { faint: true, hr: 132 } }
        - "Recheck later" { why: "Waiting lets it go on." }
      }
      move "Bleeding slows." {
        * "Empty her bladder" { set: { hr: 100 } }
        - "Give fluids only" { then: "Her pulse climbs.", set: { hr: 126, tone: "pale" } }
      }
    }`;

const lesson = (body: string) => `lesson "L" {\n  slide "s" {\n    id: "s"\n${body}\n  }\n}`;
const slideOf = (body: string) => lessonSchema.parse(compileLesson(lesson(body))).slides[0];
const failure = (body: string) => {
  try {
    compileLesson(lesson(body));
  } catch (e) {
    return (e as Error).message;
  }
  return 'compiled';
};

const CASE = slideOf(`${SCENE}\n${MOVES}`);

describe('moves with consequences', () => {
  it('carries then: and set: on the choices', () => {
    const ex = CASE.exercise!;
    if (ex.kind !== 'moves') throw new Error('not moves');
    expect(ex.steps[0].options[0]).toEqual({ text: 'Massage the fundus', set: { hr: 110 } });
    expect(ex.steps[0].options[1]).toEqual({
      text: 'Walk her to the bathroom',
      why: 'She is losing blood.',
      then: 'She feels faint as she stands.',
      set: { faint: true, hr: 132 },
    });
    expect(ex.steps[1].options[1].set).toEqual({ hr: 126, tone: 'pale' });
  });

  it('keeps a right set, shows a wrong one until the next pick, then rolls it back', () => {
    const ex = CASE.exercise as any;
    const init = { hr: 118, faint: false, tone: 'pink' };
    expect(movesSceneSet(ex, [[], []], init)).toEqual(init);
    expect(movesSceneSet(ex, [[1], []], init)).toEqual({ hr: 132, faint: true, tone: 'pink' });
    expect(movesSceneSet(ex, [[1, 2], []], init)).toEqual(init);
    expect(movesSceneSet(ex, [[1, 2, 0], []], init)).toEqual({ ...init, hr: 110 });
    expect(movesSceneSet(ex, [[0], [1]], init)).toEqual({ hr: 126, faint: false, tone: 'pale' });
    expect(movesSceneSet(ex, [[0], [1, 0]], init)).toEqual({ ...init, hr: 100 });
  });

  it('leaves a moves without set: alone', () => {
    const plain = slideOf(`    moves {
      ask "Solve"
      from "2x = 8"
      move "x = 4" {
        * "Divide by 2"
        - "Subtract 2" { why: "Undo the times." }
      }
    }`);
    expect(movesSceneSet(plain.exercise as any, [[1]], {})).toBeNull();
  });
});

describe('moves with consequences errors', () => {
  it('wants a scene for set:', () => {
    expect(failure(MOVES)).toMatch(
      /set: changes the scene, and this slide has none\. Send the scene with the moves, or drop set:/
    );
  });

  it('names the scene values when a set: key is wrong', () => {
    expect(failure(`${SCENE}\n${MOVES.replace('hr: 110', 'pulse: 110')}`)).toMatch(
      /set: "pulse" is not in the scene; it has hr, faint, tone/
    );
    expect(failure(`${SCENE}\n${MOVES.replace('hr: 110', 'hrr: 110')}`)).toMatch(
      /set: "hrr" is not in the scene — did you mean "hr"\?/
    );
  });

  it('checks each value against its kind', () => {
    expect(failure(`${SCENE}\n${MOVES.replace('hr: 110', 'hr: "110"')}`)).toMatch(
      /set: "hr" is a number, so give it a number/
    );
    expect(failure(`${SCENE}\n${MOVES.replace('faint: true', 'faint: 1')}`)).toMatch(
      /set: "faint" is a bool, so give it true or false/
    );
    expect(failure(`${SCENE}\n${MOVES.replace('tone: "pale"', 'tone: "grey"')}`)).toMatch(
      /set: "tone" is a choice, so give it one of "pink", "pale"/
    );
  });

  it('refuses then: on the right choice', () => {
    expect(
      failure(
        `${SCENE}\n${MOVES.replace('{ set: { hr: 110 } }', '{ then: "She is fine.", set: { hr: 110 } }')}`
      )
    ).toMatch(/the right choice's result is the move's own line, so drop then: here/);
  });

  it('names the props a choice takes', () => {
    expect(
      failure(
        `${SCENE}\n${MOVES.replace('then: "Her pulse climbs."', 'than: "Her pulse climbs."')}`
      )
    ).toMatch(/a choice takes why:, then: and set:, not than: — did you mean "then"\?/);
    expect(failure(`${SCENE}\n${MOVES.replace('set: { hr: 100 }', 'set: 100')}`)).toMatch(
      /set: takes the scene values to change, like set: \{ hr: 132 \}/
    );
  });
});
