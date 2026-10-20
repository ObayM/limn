import { describe, it, expect } from 'vitest';
import { compileLesson } from '@/engine/lang';
import { lessonSchema } from '@/engine/ir/lesson';
import { proseBlocks } from '@/engine/prose';
import {
  beatsOf,
  bodyOf,
  proseShown,
  revealOf,
  workedShown,
  type Beat,
} from '@/engine/runtime/beats';

const slideOf = (body: string) =>
  lessonSchema.parse(compileLesson(`lesson "L" {\n  slide "s" {\n    id: "s"\n${body}\n  }\n}`))
    .slides[0];

const kinds = (beats: Beat[]) => beats.map((b) => b.kind);
const texts = (beats: Beat[]) => beats.map((b) => b.text);

const SCENE = `    scene plane {
      x: [0, 1]
      y: [0, 1]
      param h = 1 { range: [0, 1], step: 0.1 }
      slider h
    }`;

const TIMELINE = `    scene plane {
      x: [0, 1]
      y: [0, 1]
      param h = 1 { range: [0, 1], step: 0.1 }
      step "start here" { hint: "look left" }
      step "shrink it" { animate: { h: 0.2 }, hint: "watch the gap" }
      step { animate: { h: 0.05 } }
    }`;

describe('prose beats', () => {
  it('makes a beat of every paragraph and every display math line', () => {
    const beats = beatsOf(slideOf('    > First.\n    >\n    > $$x^2 + 1$$\n    >\n    > Last.'));
    expect(kinds(beats)).toEqual(['paragraph', 'math', 'paragraph']);
    expect(texts(beats)).toEqual(['First.', 'x^2 + 1', 'Last.']);
    expect(beats.map((b) => [b.block, b.at])).toEqual([
      [0, 0],
      [0, 1],
      [0, 2],
    ]);
  });

  it('makes a beat of every list item', () => {
    const beats = beatsOf(slideOf('    > Steps:\n    > 1. one\n    > 2. two\n    > 3. three'));
    expect(kinds(beats)).toEqual(['paragraph', 'item', 'item', 'item']);
    expect(texts(beats).slice(1)).toEqual(['one', 'two', 'three']);
  });

  it('makes a beat of every table row, the header coming with the first', () => {
    const beats = beatsOf(
      slideOf('    > | a | b |\n    > |---|---|\n    > | 1 | 2 |\n    > | 3 | 4 |')
    );
    expect(kinds(beats)).toEqual(['row', 'row']);
    expect(texts(beats)).toEqual(['1 | 2', '3 | 4']);
  });

  it('shows a table with a header and no rows as one beat', () => {
    const beats = beatsOf(slideOf('    > | a | b |\n    > |---|---|'));
    expect(kinds(beats)).toEqual(['row']);
    expect(texts(beats)).toEqual(['a | b']);
  });

  it('numbers the beats of each prose block from zero', () => {
    const beats = beatsOf(
      slideOf('    > A.\n    >\n    > B.\n    note {\n      > Mind it.\n    }\n    > C.')
    );
    expect(beats.map((b) => [b.kind, b.block, b.at])).toEqual([
      ['paragraph', 0, 0],
      ['paragraph', 0, 1],
      ['callout', 1, 0],
      ['paragraph', 2, 0],
    ]);
  });

  it('keeps a live value out of the way of the list it sits in', () => {
    const beats = beatsOf(slideOf(`    > - h is \${h}\n    > - twice that is \${2 * h}\n${SCENE}`));
    expect(kinds(beats)).toEqual(['item', 'item', 'scene']);
    expect(texts(beats).slice(0, 2)).toEqual(['h is ${h}', 'twice that is ${2 * h}']);
  });

  it('counts the same beats RichText will show', () => {
    const blocks = proseBlocks('A.\n\n- x\n- y\n\n| a |\n|---|\n| 1 |\n| 2 |\n\n$$z$$');
    expect(proseShown(blocks, 0)).toEqual([0, 0, 0, 0]);
    expect(proseShown(blocks, 2)).toEqual([1, 1, 0, 0]);
    expect(proseShown(blocks, 4)).toEqual([1, 2, 1, 0]);
    expect(proseShown(blocks, 99)).toEqual([1, 2, 2, 1]);
  });
});

describe('callout and law beats', () => {
  it('makes one beat of each, with its title', () => {
    const beats = beatsOf(
      slideOf(`    definition "Current" {
      > Charge per second.
      > More than one line.
    }
    trap {
      > Not the same as voltage.
    }
    law "Charge" {
      tex: "Q = N e"
    }`)
    );
    expect(kinds(beats)).toEqual(['callout', 'callout', 'law']);
    expect(texts(beats)).toEqual([
      'Current: Charge per second.\nMore than one line.',
      'Not the same as voltage.',
      'Charge: Q = N e',
    ]);
    expect(beats.map((b) => b.block)).toEqual([0, 1, 2]);
  });
});

describe('worked beats', () => {
  const WORKED = `    worked "Solve it" {
      step "2x + 3 = 11"
      step "2x = 8" { why: "Take 3 from both sides" }
      step "x = 4" {
        why: "Halve both sides"
        detail {
          step "8 / 2 = 4"
          step "x = 4"
        }
      }
      step "x = 4 \\checkmark"
      > Check it.
    }`;

  it('makes a beat of each step, one more after a step with detail, and one for the closing text', () => {
    const beats = beatsOf(slideOf(WORKED));
    expect(kinds(beats)).toEqual(['step', 'step', 'step', 'detail', 'step', 'closing']);
    expect(texts(beats)).toEqual([
      '2x + 3 = 11',
      '2x = 8',
      'x = 4',
      '8 / 2 = 4; x = 4',
      'x = 4 \\checkmark',
      'Check it.',
    ]);
    expect(beats.map((b) => b.at)).toEqual([0, 1, 2, 3, 4, 5]);
    expect(beats.map((b) => b.step)).toEqual([0, 1, 2, 2, 3, undefined]);
  });

  it('works without a closing text or any detail', () => {
    const beats = beatsOf(slideOf('    worked {\n      step "a = b"\n      step "b = c"\n    }'));
    expect(kinds(beats)).toEqual(['step', 'step']);
  });

  it('turns a count into steps shown, details open and the closing text', () => {
    const worked = slideOf(WORKED).body![0];
    if (worked.kind !== 'worked') throw new Error('expected a worked block');
    expect(workedShown(worked, 0)).toEqual({
      steps: 0,
      open: [false, false, false, false],
      closing: false,
    });
    expect(workedShown(worked, 3)).toEqual({
      steps: 3,
      open: [false, false, false, false],
      closing: false,
    });
    expect(workedShown(worked, 4)).toEqual({
      steps: 3,
      open: [false, false, true, false],
      closing: false,
    });
    expect(workedShown(worked, 6)).toEqual({
      steps: 4,
      open: [false, false, true, false],
      closing: true,
    });
  });
});

describe('scene beats', () => {
  it('makes the scene appearing one beat when it has no timeline', () => {
    const beats = beatsOf(slideOf(`    > Look.\n${SCENE}`));
    expect(beats.map((b) => [b.kind, b.block, b.at])).toEqual([
      ['paragraph', 0, 0],
      ['scene', 1, 0],
    ]);
    expect(beats[1].step).toBeUndefined();
  });

  it('makes each timeline step after the first a beat of its own', () => {
    const beats = beatsOf(slideOf(TIMELINE));
    expect(kinds(beats)).toEqual(['scene', 'timeline', 'timeline']);
    expect(beats.map((b) => b.step)).toEqual([0, 1, 2]);
    expect(beats.map((b) => b.at)).toEqual([0, 1, 2]);
    expect(beats[0]).toMatchObject({ narrate: 'start here', hint: 'look left' });
    expect(beats[1]).toMatchObject({
      text: 'shrink it',
      narrate: 'shrink it',
      hint: 'watch the gap',
    });
    expect(beats[2].narrate).toBeUndefined();
    expect(beats[2].hint).toBeUndefined();
    expect(beats[2].text).toBe('step 3');
  });

  it('puts a scene written after text where it was written', () => {
    const beats = beatsOf(slideOf(`    > Before.\n${TIMELINE}\n    > After.`));
    expect(beats.map((b) => [b.kind, b.block])).toEqual([
      ['paragraph', 0],
      ['scene', 1],
      ['timeline', 1],
      ['timeline', 1],
      ['paragraph', 2],
    ]);
  });

  it('appends the scene after the body when none was written into it', () => {
    const slide = slideOf(`    > Before.\n    > Still text.\n${SCENE}`);
    expect(bodyOf(slide).map((b) => b.kind)).toEqual(['prose', 'scene']);
    expect(beatsOf(slide).map((b) => [b.kind, b.block])).toEqual([
      ['paragraph', 0],
      ['scene', 1],
    ]);
  });

  it('gives a second scene its own beat', () => {
    const second = `    scene plane {\n      x: [0, 1]\n      y: [0, 1]\n    }`;
    const beats = beatsOf(slideOf(`${TIMELINE}\n    > Between.\n${second}`));
    expect(beats.map((b) => [b.kind, b.block])).toEqual([
      ['scene', 0],
      ['timeline', 0],
      ['timeline', 0],
      ['paragraph', 1],
      ['scene', 2],
    ]);
  });
});

describe('goal and exercise beats', () => {
  const QUIZ = `    quiz {
      ask "Why?"
      * "because"
      - "no"
    }`;

  it('makes all the goals one beat and the exercise one after it', () => {
    const beats = beatsOf(
      slideOf(
        `${SCENE}\n    goal "Shrink h" { when: h < 0.5 }\n    goal "Grow h" { when: h > 0.5 }\n${QUIZ}`
      )
    );
    expect(kinds(beats)).toEqual(['scene', 'goals', 'exercise']);
    expect(beats[1]).toMatchObject({ block: -1, at: 0, text: 'Shrink h; Grow h' });
    expect(beats[2]).toMatchObject({ block: -1, at: 0, text: 'Why?' });
  });

  it('puts them after every body block, whatever order they were written in', () => {
    const beats = beatsOf(slideOf(`${QUIZ}\n    > Afterwards.`));
    expect(kinds(beats)).toEqual(['paragraph', 'exercise']);
  });

  it('gives a slide with nothing on it no beats', () => {
    expect(beatsOf({})).toEqual([]);
  });
});

describe('revealOf', () => {
  const slide = slideOf(`    > One.
    >
    > Two.
    worked {
      step "a = b"
      step "b = c" { detail { step "b = d" } }
    }
${TIMELINE}
    goal "Shrink h" { when: h < 0.5 }
    quiz {
      ask "Why?"
      * "because"
      - "no"
    }`);
  const beats = beatsOf(slide);

  it('lists the beats in the order the slide shows them', () => {
    expect(kinds(beats)).toEqual([
      'paragraph',
      'paragraph',
      'step',
      'step',
      'detail',
      'scene',
      'timeline',
      'timeline',
      'goals',
      'exercise',
    ]);
  });

  it('reveals nothing at zero, and treats a negative count as zero', () => {
    const none = { blocks: [0, 0, 0], goals: 0, exercise: 0 };
    expect(revealOf(beats, 0)).toEqual(none);
    expect(revealOf(beats, -3)).toEqual(none);
  });

  it('counts the revealed beats of each block', () => {
    expect(revealOf(beats, 1)).toEqual({ blocks: [1, 0, 0], goals: 0, exercise: 0 });
    expect(revealOf(beats, 4)).toEqual({ blocks: [2, 2, 0], goals: 0, exercise: 0 });
    expect(revealOf(beats, 7)).toEqual({ blocks: [2, 3, 2], goals: 0, exercise: 0 });
  });

  it('reveals the goals and the exercise last', () => {
    expect(revealOf(beats, 9)).toEqual({ blocks: [2, 3, 3], goals: 1, exercise: 0 });
    expect(revealOf(beats, 10)).toEqual({ blocks: [2, 3, 3], goals: 1, exercise: 1 });
  });

  it('shows everything for a count past the end', () => {
    expect(revealOf(beats, 99)).toEqual(revealOf(beats, beats.length));
  });

  it('has nothing to reveal on an empty slide', () => {
    expect(revealOf([], 5)).toEqual({ blocks: [], goals: 0, exercise: 0 });
  });
});
