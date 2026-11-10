import { describe, it, expect } from 'vitest';
import { compileLesson } from '@/engine/lang';
import { lessonSchema, withTerms } from '@/engine/ir/lesson';
import { verifyLesson } from '@/engine/verify';

const DRIFT = `  term drift "Drift velocity" {
    > The slow average speed of the free electrons
    > along a wire.
  }`;

const lessonOf = (head: string, body: string) =>
  lessonSchema.parse(
    compileLesson(`lesson "L" {\n${head}\n  slide "s" {\n    id: "s"\n${body}\n  }\n}`)
  );
const failing = (head: string, body: string) => () => lessonOf(head, body);

describe('term', () => {
  it('compiles into the lesson glossary, with its lines joined like prose', () => {
    expect(lessonOf(DRIFT, '    > Text.').terms).toEqual([
      {
        key: 'drift',
        label: 'Drift velocity',
        text: 'The slow average speed of the free electrons\nalong a wire.',
      },
    ]);
  });

  it('leaves the lesson without a glossary when none is declared', () => {
    expect(lessonOf('', '    > Text.').terms).toBeUndefined();
  });

  it('keeps a marked word in the text as written', () => {
    const lesson = lessonOf(DRIFT, '    > The [drift velocity]{term:drift} is tiny.');
    expect(lesson.slides[0].body).toEqual([
      { kind: 'prose', text: 'The [drift velocity]{term:drift} is tiny.' },
    ]);
  });

  it('can be marked in a callout and in a law', () => {
    const lesson = lessonOf(
      DRIFT,
      `    definition {\n      > The [drift]{term:drift}.\n    }\n    law "Speed" {\n      tex: "v = d/t"\n      > The [drift]{term:drift} again.\n    }`
    );
    expect(JSON.stringify(lesson.slides[0].body).match(/\{term:drift\}/g)).toHaveLength(2);
  });

  it('tints its meaning with the lesson roles', () => {
    const lesson = lessonOf(
      `  role flow = accent\n  term amp "Ampere" {\n    > One coulomb of [charge]{flow} each second.\n  }`,
      '    > Text.'
    );
    expect(lesson.terms![0].text).toBe('One coulomb of [charge]{accent:flow} each second.');
  });

  it('refuses a marked word whose term nobody declared, and suggests the near one', () => {
    expect(failing(DRIFT, '    > The [speed]{term:drfit} is tiny.')).toThrow(
      /\[\.\.\.\]\{term:drfit\}: this lesson declares no term "drfit".*drift/
    );
    expect(failing('', '    > The [speed]{term:drift} is tiny.')).toThrow(
      /declares no term "drift"/
    );
  });

  it('refuses a key that is not lowercase latin', () => {
    expect(failing('  term Drift "Drift" {\n    > Slow.\n  }', '    > Text.')).toThrow(
      /term Drift: the key is lowercase latin letters, digits and _/
    );
    expect(failing(DRIFT, '    > The [speed]{term:Drift} is tiny.')).toThrow(
      /declares no term "Drift"/
    );
  });

  it('refuses a term declared twice', () => {
    expect(failing(`${DRIFT}\n${DRIFT}`, '    > Text.')).toThrow(/term drift is declared twice/);
  });

  it('needs a word and a meaning', () => {
    expect(failing('  term drift "" {\n    > Slow.\n  }', '    > Text.')).toThrow(
      /term drift needs the word it explains/
    );
    expect(failing('  term drift "Drift" {\n  }', '    > Text.')).toThrow(
      /term drift needs at least one > line/
    );
  });

  it('holds only > lines', () => {
    expect(failing('  term drift "Drift" {\n    source: "p. 3"\n  }', '    > Text.')).toThrow(
      /unexpected "source" in term; it holds > lines saying what the word means/
    );
  });

  it('will not let one meaning lean on another term', () => {
    expect(
      failing(
        `${DRIFT}\n  term amp "Ampere" {\n    > See the [drift]{term:drift}.\n  }`,
        '    > Text.'
      )
    ).toThrow(/term amp: a meaning can't lean on another term/);
  });

  it('can be marked in the question of an exercise', () => {
    const lesson = lessonOf(
      DRIFT,
      '    quiz {\n      ask "What is the [drift]{term:drift}?"\n      * "a"\n      - "b"\n    }'
    );
    expect(lesson.slides[0].exercise?.prompt).toBe('What is the [drift]{term:drift}?');
    expect(
      failing(
        DRIFT,
        '    quiz {\n      ask "What is the [drift]{term:drif}?"\n      * "a"\n      - "b"\n    }'
      )
    ).toThrow(/declares no term "drif"/);
  });

  it('keeps a glossary word out of the options and hints of an exercise and out of a goal', () => {
    expect(
      failing(
        DRIFT,
        '    quiz {\n      ask "What is it?"\n      * "the [drift]{term:drift}"\n      - "b"\n    }'
      )
    ).toThrow(/a glossary word opens from the text of a slide or from the question/);
    expect(
      failing(
        DRIFT,
        '    quiz {\n      ask "What is it?"\n      * "a"\n      - "b"\n      hint "the [drift]{term:drift}"\n    }'
      )
    ).toThrow(/a glossary word opens from the text of a slide or from the question/);
    expect(
      failing(
        DRIFT,
        `    scene plane {\n      x: [0, 1]\n      y: [0, 1]\n      param h = 0 { range: [0, 1], step: 0.1 }\n      slider h\n    }\n    goal "Raise the [drift]{term:drift}" { when: h > 0.5 }`
      )
    ).toThrow(/a glossary word opens from the text of a slide or from the question/);
  });

  it('reads to the content checks like the same sentence unmarked', () => {
    const codes = (head: string, body: string) =>
      verifyLesson(lessonOf(head, body)).map((f) => f.code);
    expect(codes(DRIFT, '    > The [drift velocity]{term:drift} is tiny.')).toEqual(
      codes('', '    > The drift velocity is tiny.')
    );
  });
});

describe('a slide served away from its lesson', () => {
  const VOLT = `  term volt "Voltage" {\n    > The push.\n  }`;
  const lesson = lessonOf(
    `${DRIFT}\n${VOLT}`,
    `    > The [drift velocity]{term:drift} is tiny.\n    tip {\n      > And [drift]{term:drift} again.\n    }`
  );

  it('takes along the entries its own text marks, once each', () => {
    const slide = withTerms(lesson.slides[0], lesson.terms);
    expect(slide.terms!.map((t) => t.key)).toEqual(['drift']);
    expect(slide.terms![0]).toBe(lesson.terms![0]);
  });

  it('is left as it is when it marks nothing or the lesson has no glossary', () => {
    const plain = lessonOf(DRIFT, '    > Text.').slides[0];
    expect(withTerms(plain, lessonOf(DRIFT, '    > Text.').terms)).toBe(plain);
    expect(withTerms(lesson.slides[0], undefined)).toBe(lesson.slides[0]);
  });
});
