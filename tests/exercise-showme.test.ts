import { describe, it, expect } from 'vitest';
import { compileLesson } from '@/engine/lang';
import { lessonSchema } from '@/engine/ir/lesson';

const SCENE = `    scene plane {
      x: [0, 1]
      y: [0, 1]
      param h = 1 { range: [0, 1], step: 0.001 }
      choice side = "left" { options: ["left", "right"] }
      slider h
      picker side
    }`;

const slideOf = (exercise: string, scene = SCENE) =>
  lessonSchema.parse(
    compileLesson(`lesson "L" {\n  slide "s" {\n    id: "s"\n${scene}\n${exercise}\n  }\n}`)
  ).slides[0];

const quiz = (extra: string, hints = '      hint "Drag the slider left"') => `    quiz {
      ask "Which way does it lean?"
      * "left"
      - "right"
${hints}
${extra}
    }`;

describe('showme on an exercise', () => {
  it('compiles to the exercise, with its duration', () => {
    const slide = slideOf(quiz('      showme: { h: 0.001, side: "right" }\n      dur: 0'));
    expect(slide.exercise!.showme).toEqual({ set: { h: 0.001, side: 'right' }, duration: 0 });
  });

  it('leaves the duration to the player when there is no dur:', () => {
    const slide = slideOf(quiz('      showme: { h: 0.5 }'));
    expect(slide.exercise!.showme).toEqual({ set: { h: 0.5 } });
  });

  it('works on any kind, not just a quiz', () => {
    const slide = slideOf(`    numeric {
      ask "How far?"
      answer: 3
      hint "Read it off the slider"
      showme: { h: 0.3 }
    }`);
    expect(slide.exercise!.showme).toEqual({ set: { h: 0.3 } });
  });

  it('is checked against the scene like a goal', () => {
    expect(() => slideOf(quiz('      showme: { hh: 0.5 }'))).toThrow(
      /showme: "hh" is not defined here.*did you mean "h"/
    );
    expect(() => slideOf(quiz('      showme: { side: "up" }'))).toThrow(/no option "up"/);
    expect(() => slideOf(quiz('      showme: { h: "left" }'))).toThrow(/takes no text/);
    expect(() => slideOf(quiz('      showme: { side: 1 }'))).toThrow(/one of its options/);
    expect(() => slideOf(quiz('      showme: 3'))).toThrow(/must be a \{ key: value \} dict/);
    expect(() => slideOf(quiz('      dur: 500'))).toThrow(/dur: only means something with showme:/);
  });

  it('needs a scene on the slide to play on', () => {
    expect(() => slideOf(quiz('      showme: { h: 0.5 }'), '')).toThrow(/scene/);
  });

  it('comes after the hints, so it needs one', () => {
    expect(() => slideOf(quiz('      showme: { h: 0.5 }', ''))).toThrow(/hint/);
  });
});
