import { describe, it, expect } from 'vitest';
import { compileLesson } from '@/engine/lang';
import {
  CALLOUT_TONES,
  LESSON_IR_VERSION,
  irNeedsRecompile,
  lessonSchema,
  slideProse,
} from '@/engine/ir/lesson';
import { emptyMemory, remember, withMemory } from '@/engine/runtime/memory';
import { instantiate } from '@/engine/runtime/variant';
import { lessonLinks } from '@/engine/links';
import { verifyLesson } from '@/engine/verify';
import { buildTutorContext, renderContext } from '@/lib/tutor';

const lessonOf = (body: string, head = '') =>
  lessonSchema.parse(
    compileLesson(`lesson "L" {\n${head}\n  slide "s" {\n    id: "s"\n${body}\n  }\n}`)
  );
const slideOf = (body: string, head = '') => lessonOf(body, head).slides[0];

const SCENE = `    scene plane {
      x: [0, 1]
      y: [0, 1]
      param h = 1 { range: [0, 1], step: 0.1 }
      slider h
    }`;

describe('callouts', () => {
  for (const tone of CALLOUT_TONES) {
    it(`compiles a ${tone} block`, () => {
      const slide = slideOf(`    ${tone} {\n      > Current is charge per second.\n    }`);
      expect(slide.body).toEqual([
        { kind: 'callout', tone, text: 'Current is charge per second.' },
      ]);
    });
  }

  it('takes a title and a source, and joins its lines like prose does', () => {
    const slide = slideOf(`    definition "Electric current" {
      source: "Textbook, p. 14"
      > The charge passing a point
      > each second.
    }`);
    expect(slide.body).toEqual([
      {
        kind: 'callout',
        tone: 'definition',
        title: 'Electric current',
        source: 'Textbook, p. 14',
        text: 'The charge passing a point\neach second.',
      },
    ]);
  });

  it('tints its title and text with the lesson roles', () => {
    const slide = slideOf(
      `    trap "The [current]{flow} is not used up" {\n      > $\\textcolor{flow}{I}$ is the same on both sides.\n    }`,
      '  role flow = accent'
    );
    expect(slide.body![0]).toMatchObject({
      title: 'The [current]{accent:flow} is not used up',
      text: '$\\textcolor{accent}{I}$ is the same on both sides.',
    });
  });

  it('refuses an empty callout', () => {
    expect(() => slideOf('    tip {\n    }')).toThrow(/tip needs at least one > line inside it/);
  });

  it('refuses anything but > lines and source: inside', () => {
    expect(() => slideOf('    note {\n      > fine\n      color: primary\n    }')).toThrow(
      /unexpected "color" in note; it holds > lines and an optional source:/
    );
    expect(() => slideOf('    more "Why?" {\n      "loose text"\n    }')).toThrow(
      /unexpected STR in more/
    );
  });

  it('refuses a source that is not a string', () => {
    expect(() => slideOf('    definition {\n      source: 14\n      > text\n    }')).toThrow(
      /definition source: must be a string/
    );
  });

  it('refuses an empty title', () => {
    expect(() => slideOf('    more "" {\n      > text\n    }')).toThrow(/more has an empty title/);
  });

  it('refuses memory in a source, which is shown as plain text', () => {
    expect(() =>
      slideOf(`    definition {\n      source: 'p. \${answer("s")}'\n      > text\n    }`)
    ).toThrow(/definition source: is shown as plain text/);
  });

  it('takes an f-string title, like a slide does', () => {
    const slide = slideOf('    tip f"Shortcut" {\n      > text\n    }');
    expect(slide.body![0]).toMatchObject({ tone: 'tip', title: 'Shortcut' });
  });

  it('refuses a role nobody declared, same as prose', () => {
    expect(() =>
      slideOf('    tip {\n      > the [gap]{gapp}\n    }', '  role gap = primary')
    ).toThrow(/"gapp" is not a colour role or a colour.*did you mean "gap"/);
  });

  it('still reads def as a macro, not a callout', () => {
    expect(() => slideOf('    def {\n      > text\n    }')).toThrow(/unexpected "def" in slide/);
  });
});

describe('slide body order', () => {
  it('keeps prose, callouts and the scene in the order they were written', () => {
    const slide = slideOf(`    > Before.
    definition {
      > A thing.
    }
${SCENE}
    > After the picture.
    more "Still stuck?" {
      > Another angle.
    }`);
    expect(slide.body!.map((b) => (b.kind === 'callout' ? b.tone : b.kind))).toEqual([
      'prose',
      'definition',
      'scene',
      'prose',
      'more',
    ]);
    expect(slide.scene).toBeTruthy();
  });

  it('merges prose that is only split by a property or an exercise', () => {
    const slide = slideOf(`    > One.
    cat: "Basics"
    > Two.
    quiz {
      ask "q"
      * "a"
      - "b"
    }
    > Three.`);
    expect(slide.body).toEqual([{ kind: 'prose', text: 'One.\n\nTwo.\n\nThree.' }]);
  });

  it('gives a scene written after text its own slot, where it was written', () => {
    const slide = slideOf(`    > Lead in.
${SCENE}
    > Between.
    scene plane {
      x: [0, 1]
      y: [0, 1]
    }
    > Out.`);
    expect(slide.body!.map((b) => b.kind)).toEqual(['prose', 'scene', 'prose', 'scene', 'prose']);
    expect(slide.pane).toBeUndefined();
    expect(slide.scenes).toHaveLength(1);
  });

  it('makes no block out of a bare > line', () => {
    const slide = slideOf(`    >\n${SCENE}\n    > After.\n    cat: "x"\n    >`);
    expect(slide.body).toEqual([{ kind: 'scene' }, { kind: 'prose', text: 'After.' }]);
  });

  it('leaves body off a slide with nothing to say', () => {
    const slide = slideOf('    quiz {\n      ask "q"\n      * "a"\n      - "b"\n    }');
    expect(slide.body).toBeUndefined();
  });
});

describe('what reads a slide still sees the callouts', () => {
  it('counts title and text as prose', () => {
    const slide = slideOf(`    > Lead.
    definition "Current" {
      source: "p. 14"
      > Charge per second.
    }`);
    expect(slideProse(slide)).toBe('Lead.\n\nCurrent\n\nCharge per second.');
  });

  it('fills lesson memory inside a callout', () => {
    const lesson = lessonSchema.parse(
      compileLesson(`lesson "L" {
  slide "Bet" {
    id: "bet"
    quiz {
      ask "Which way?"
      * "up"
      - "down"
    }
  }
  slide "Reveal" {
    id: "reveal"
    note 'You said \${answer("bet")}' {
      > And \${answer("bet", "nothing")} it was.
    }
  }
}`)
    );
    const [bet, reveal] = lesson.slides;
    expect(withMemory(reveal, emptyMemory()).body![0]).toMatchObject({
      title: 'You said ?',
      text: 'And nothing it was.',
    });
    expect(withMemory(reveal, remember(emptyMemory(), bet, 0)).body![0]).toMatchObject({
      title: 'You said up',
      text: 'And up it was.',
    });
  });

  it('refuses memory of a slide that comes later, inside a callout too', () => {
    expect(() =>
      compileLesson(`lesson "L" {
  slide "First" {
    id: "first"
    tip {
      > You said \${answer("later")}.
    }
  }
  slide "Later" {
    id: "later"
    quiz {
      ask "q"
      * "a"
      - "b"
    }
  }
}`)
    ).toThrow(/later/);
  });

  it('fills the numbers of a variant inside a callout', () => {
    const slide = slideOf(`    tip {
      > Start from \${a}.
    }
    numeric {
      vary a in [3, 5]
      ask "What is \${a} + 1?"
      answer: a + 1
    }`);
    const texts = [0, 1].map((seed) => {
      const block = instantiate(slide, seed).body![0];
      return block.kind === 'callout' ? block.text : '';
    });
    expect(texts.sort()).toEqual(['Start from 3.', 'Start from 5.']);
  });

  it('finds a lesson link inside a callout', () => {
    const lesson = lessonOf('    more {\n      > See [the basics](lesson:limits-1).\n    }');
    expect(lessonLinks(lesson)).toEqual([{ slideId: 's', key: 'limits-1' }]);
  });

  it('shows the tutor what the callout says', () => {
    const lesson = lessonOf('    definition "Current" {\n      > Charge per second.\n    }');
    const rendered = renderContext(buildTutorContext(lesson, 's', {})!);
    expect(rendered).toContain('Current');
    expect(rendered).toContain('Charge per second.');
  });

  it('flags a bare latin letter in an arabic callout', () => {
    const lesson = lessonOf('    definition "شدة التيار" {\n      > التيار I هو الشحنة.\n    }');
    const codes = verifyLesson(lesson).map((f) => f.code);
    expect(codes).toContain('V_AR_LATIN');
  });
});

describe('ir from before the body', () => {
  it('fails the schema and is marked for a recompile', () => {
    const old = {
      version: LESSON_IR_VERSION - 1,
      title: 'L',
      slides: [{ id: 's', prose: 'Hello.' }],
    };
    expect(irNeedsRecompile(old)).toBe(true);
    expect(lessonSchema.safeParse(old).success).toBe(false);
  });
});
