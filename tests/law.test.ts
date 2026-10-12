import { describe, it, expect } from 'vitest';
import { compileLesson } from '@/engine/lang';
import { lawsOf, lessonSchema, slideProse } from '@/engine/ir/lesson';
import { emptyMemory, remember, withMemory } from '@/engine/runtime/memory';

const lessonOf = (body: string, head = '') =>
  lessonSchema.parse(
    compileLesson(`lesson "L" {\n${head}\n  slide "s" {\n    id: "s"\n${body}\n  }\n}`)
  );
const slideOf = (body: string, head = '') => lessonOf(body, head).slides[0];
const failing = (body: string) => () => slideOf(body);

const CURRENT = `    law "Electric current" {
      tex: "I = \\dfrac{Q}{t}"
      units: "$I$ in A, $Q$ in C, $t$ in s"
      > The charge that passes a point
      > each second.
    }`;

describe('law', () => {
  it('compiles to a block with its name, formula, units and text', () => {
    expect(slideOf(CURRENT).body).toEqual([
      {
        kind: 'law',
        name: 'Electric current',
        tex: 'I = \\dfrac{Q}{t}',
        units: '$I$ in A, $Q$ in C, $t$ in s',
        text: 'The charge that passes a point\neach second.',
      },
    ]);
  });

  it('needs only a name and a formula', () => {
    expect(slideOf('    law "Charge" {\n      tex: "Q = N e"\n    }').body).toEqual([
      { kind: 'law', name: 'Charge', tex: 'Q = N e' },
    ]);
  });

  it('sits in the body where it was written', () => {
    const slide = slideOf(`    > Before.\n${CURRENT}\n    > After.`);
    expect(slide.body!.map((b) => b.kind)).toEqual(['prose', 'law', 'prose']);
  });

  it('leaves the formula alone and tints the units and the text with the lesson roles', () => {
    const slide = slideOf(
      `    law "Current" {
      tex: "\\textcolor{current}{I} = \\dfrac{Q}{t}"
      units: "the [current]{flow} in A"
      > More [charge]{flow} each second.
    }
    > A [word]{flow} in prose.`,
      '  role flow = accent'
    );
    const [law, prose] = slide.body!;
    const tint = (prose as { text: string }).text.match(/\{([\w:]+)\}/)![1];
    expect(law).toMatchObject({
      tex: '\\textcolor{current}{I} = \\dfrac{Q}{t}',
      units: `the [current]{${tint}} in A`,
      text: `More [charge]{${tint}} each second.`,
    });
  });

  it('refuses a role nobody declared in its units', () => {
    expect(
      failing('    law "Current" {\n      tex: "I"\n      units: "the [current]{nope}"\n    }')
    ).toThrow(/"nope" is not a colour role/);
  });

  it('needs a formula', () => {
    expect(failing('    law "Current" {\n      > Just words.\n    }')).toThrow(
      /law "Current" needs tex: "\.\.\." holding the formula/
    );
  });

  it('wants the formula without the dollar signs', () => {
    expect(failing('    law "Current" {\n      tex: "$I = Q/t$"\n    }')).toThrow(
      /leave out the \$ around it/
    );
  });

  it('needs a name', () => {
    expect(failing('    law "" {\n      tex: "I = Q/t"\n    }')).toThrow(/law needs a name/);
  });

  it('wants units as a string', () => {
    expect(failing('    law "Current" {\n      tex: "I = Q/t"\n      units: 5\n    }')).toThrow(
      /units: must be a string/
    );
  });

  it('says what it holds when it meets anything else', () => {
    expect(failing('    law "Current" {\n      tex: "I"\n      source: "p. 14"\n    }')).toThrow(
      /unexpected "source" in law; it holds tex:, an optional units: and > lines/
    );
  });

  it('reads out as its name, formula, units and text', () => {
    expect(slideProse(slideOf(CURRENT))).toBe(
      'Electric current\n\n$$I = \\dfrac{Q}{t}$$\n\n$I$ in A, $Q$ in C, $t$ in s\n\nThe charge that passes a point\neach second.'
    );
  });

  it('fills a remembered answer into its text and never into its formula', () => {
    const lesson = lessonOf(
      `    quiz {\n      ask "Pick"\n      * "amps"\n      - "volts"\n    }\n  }\n  slide "t" {\n    id: "t"\n    law "Current" {\n      tex: "I = Q/t"\n      > 'You said \${answer("s")}.'\n    }`
    );
    const memory = remember(emptyMemory(), lesson.slides[0], 0);
    const [law] = withMemory(lesson.slides[1], memory).body!;
    expect(law).toMatchObject({ tex: 'I = Q/t', text: "'You said amps.'" });
  });
});

describe('lawsOf', () => {
  const lesson = lessonOf(
    `${CURRENT}
  }
  slide "Again" {
    id: "again"
${CURRENT}
    law "Charge" {
      tex: "Q = N e"
    }
  }
  slide "Aside" {
    id: "aside"
    hidden: true
    law "Off the path" {
      tex: "x = 1"
    }`
  );

  it('lists each formula once, in lesson order, leaving detours out', () => {
    expect(lawsOf(lesson.slides).map((l) => l.name)).toEqual(['Electric current', 'Charge']);
  });

  it('is empty for a lesson with none', () => {
    expect(lawsOf(lessonOf('    > Just words.').slides)).toEqual([]);
  });
});
