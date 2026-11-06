import React from 'react';
import { describe, it, expect } from 'vitest';
import { render } from '@testing-library/react';
import { compileLesson } from '@/engine/lang';
import { lessonSchema } from '@/engine/ir/lesson';
import { exercises } from '@/components/lesson/exercises';
import NumericExercise from '@/components/lesson/exercises/NumericExercise';
import MovesExercise from '@/components/lesson/exercises/MovesExercise';
import MatchExercise from '@/components/lesson/exercises/MatchExercise';
import SortExercise from '@/components/lesson/exercises/SortExercise';

const WIDE = String.raw`\sqrt{(-2 - 1)^2 + (-3 - 1)^2} + \sqrt{(-2 - 1)^2 + (-3 - 1)^2}`;

const slideOf = (body: string) =>
  lessonSchema.parse(compileLesson(`lesson "L" {\n  slide "s" { id: "s"\n${body}\n  }\n}`))
    .slides[0];

const show = (Exercise: React.ComponentType<any>, kind: keyof typeof exercises, body: string) => {
  const slide = slideOf(body);
  return render(
    <Exercise
      slide={slide}
      value={exercises[kind].initial(slide)}
      checked={false}
      correct={null}
      onChange={() => {}}
    />
  ).container;
};

const MOVES = `moves {
  ask "Solve"
  from "2x = 8"
  move "x = 4" {
    * "Divide by 2"
    - "Add 2"
  }
}`;
const MATCH = `match {
  ask "m"
  pair "a" -> "one"
  pair "b" -> "two"
}`;

describe('exercise prompts that hold a long equation', () => {
  it('scroll in their own box, whatever the kind', () => {
    const asks: [React.ComponentType<any>, keyof typeof exercises, string][] = [
      [NumericExercise, 'numeric', `numeric {\n ask "$${WIDE}$"\n answer: 1\n }`],
      [MovesExercise, 'moves', MOVES.replace('"Solve"', `"$${WIDE}$"`)],
      [MatchExercise, 'match', MATCH.replace('"m"', `"$${WIDE}$"`)],
      [SortExercise, 'sort', `sort {\n ask "$${WIDE}$"\n bin "A": ["a"]\n bin "B": ["b"]\n }`],
    ];
    for (const [Exercise, kind, body] of asks) {
      const prompt = show(Exercise, kind, body).querySelector('.rich-text.font-semibold');
      expect(prompt, kind).toHaveClass('scroll-quiet');
    }
  });
});

describe('moves choices and match rows', () => {
  it('sit in a single shrinkable column and scroll their own text', () => {
    const group = show(MovesExercise, 'moves', MOVES).querySelector('[role="group"]')!;
    expect(group).toHaveClass('grid-cols-1');
    const texts = group.querySelectorAll('button .rich-text');
    expect(texts.length).toBeGreaterThan(0);
    for (const text of texts) expect(text).toHaveClass('scroll-quiet', 'block');
    const match = show(MatchExercise, 'match', MATCH);
    expect(match.querySelector('.grid')!.className).toContain('grid-cols-1');
  });
});
