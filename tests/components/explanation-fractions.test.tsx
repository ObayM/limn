import { describe, it, expect } from 'vitest';
import { render } from '@testing-library/react';
import { compileLesson } from '@/engine/lang';
import { lessonSchema } from '@/engine/ir/lesson';
import { MathNotationProvider, type MathNotation } from '@/engine/artex/context';
import { exercises } from '@/components/lesson/exercises';
import QuizExercise from '@/components/lesson/exercises/QuizExercise';
import NumericExercise from '@/components/lesson/exercises/NumericExercise';
import BuildExercise from '@/components/lesson/exercises/BuildExercise';
import HotspotExercise from '@/components/lesson/exercises/HotspotExercise';
import SketchExercise from '@/components/lesson/exercises/SketchExercise';
import MatchExercise from '@/components/lesson/exercises/MatchExercise';
import OrderExercise from '@/components/lesson/exercises/OrderExercise';
import SortExercise from '@/components/lesson/exercises/SortExercise';
import TableExercise from '@/components/lesson/exercises/TableExercise';
import MovesExercise from '@/components/lesson/exercises/MovesExercise';
import EssayExercise from '@/components/lesson/exercises/EssayExercise';

const WHY = String.raw`! "half of it, $\frac{1}{2}$"`;
const SCENE = `scene plane {
      x: [-3, 3]
      y: [-3, 3]
    }`;

const KINDS = {
  quiz: [
    QuizExercise,
    String.raw`quiz {
      ask "Pick $\frac{1}{2}$"
      * "a"
      - "b"
      ${WHY}
    }`,
  ],
  numeric: [
    NumericExercise,
    `numeric {
      ask "n"
      answer: 2
      ${WHY}
    }`,
  ],
  build: [
    BuildExercise,
    `build {
      ask "b"
      bank: ["x", "y"]
      answer: ["x"]
      ${WHY}
    }`,
  ],
  hotspot: [
    HotspotExercise,
    `${SCENE}
    hotspot {
      ask "h"
      target circle (0, 0) { r: 1 }
      ${WHY}
    }`,
  ],
  sketch: [
    SketchExercise,
    `${SCENE}
    sketch curve {
      ask "s"
      follows: x
      over: [-2, 2]
      tol: 0.5
      ${WHY}
    }`,
  ],
  match: [
    MatchExercise,
    `match {
      ask "m"
      pair "a" -> "one"
      pair "b" -> "two"
      ${WHY}
    }`,
  ],
  order: [
    OrderExercise,
    `order {
      ask "o"
      item "first"
      item "second"
      ${WHY}
    }`,
  ],
  sort: [
    SortExercise,
    `sort {
      ask "s"
      bin "A": ["a"]
      bin "B": ["b"]
      ${WHY}
    }`,
  ],
  table: [
    TableExercise,
    `table {
      ask "t"
      header: ["x", "y"]
      row: 1, blank(2)
      ${WHY}
    }`,
  ],
  moves: [
    MovesExercise,
    `moves {
      ask "Solve"
      from "2x = 8"
      move "x = 4" {
        * "Divide by 2"
        - "Add 2"
      }
      ${WHY}
    }`,
  ],
  essay: [
    EssayExercise,
    `essay {
      ask "e"
      > model
      ${WHY}
    }`,
  ],
} as const;

const slideOf = (body: string) =>
  lessonSchema.parse(compileLesson(`lesson "L" {\n  slide "s" {\n    id: "s"\n    ${body}\n  }\n}`))
    .slides[0];

const explanation = (kind: keyof typeof KINDS, notation: MathNotation) => {
  const [Exercise, body] = KINDS[kind];
  const slide = slideOf(body);
  const { container } = render(
    <MathNotationProvider notation={notation}>
      <Exercise
        slide={slide}
        value={exercises[kind].initial(slide)}
        checked
        correct
        revealAnswer
        onChange={() => {}}
      />
    </MathNotationProvider>
  );
  const box = [...container.querySelectorAll('.rich-text')].find((el) =>
    el.textContent?.includes('half of it')
  );
  return { box, container };
};

describe('a fraction in an explanation box', () => {
  for (const notation of ['latin', 'ar'] as const) {
    for (const kind of Object.keys(KINDS) as (keyof typeof KINDS)[]) {
      it(`is set full size in a ${kind} exercise (${notation})`, () => {
        const { box } = explanation(kind, notation);
        expect(box).toBeTruthy();
        expect(box!.querySelector('mstyle[displaystyle="true"]')).toBeTruthy();
      });
    }
  }

  it('lets a long arabic formula in the box break after its equals signs', () => {
    const slide = slideOf(String.raw`numeric {
      ask "$y = 2$"
      answer: 2
      ! "$y = \frac{4}{2} = 2$"
    }`);
    const { container } = render(
      <MathNotationProvider notation="ar">
        <NumericExercise slide={slide} value="2" checked correct onChange={() => {}} />
      </MathNotationProvider>
    );
    const [prompt, box] = container.querySelectorAll('.rich-text');
    expect(prompt.querySelectorAll('math')).toHaveLength(1);
    expect(box.querySelectorAll('math')).toHaveLength(3);
    expect(box.querySelectorAll('wbr')).toHaveLength(2);
  });

  it('leaves the fractions in the question at text size', () => {
    const { box, container } = explanation('quiz', 'latin');
    const prompt = [...container.querySelectorAll('.rich-text')].find((el) => el !== box)!;
    expect(prompt.querySelector('mfrac')).toBeTruthy();
    expect(prompt.querySelector('mstyle[displaystyle="true"]')).toBeNull();
  });
});
