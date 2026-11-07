import { describe, it, expect } from 'vitest';
import { compileLesson } from '@/engine/lang';
import { lessonSchema, slideProse } from '@/engine/ir/lesson';
import { lowerNew, splitRelation } from '@/engine/worked';
import { emptyMemory, remember, withMemory } from '@/engine/runtime/memory';
import { arabicMath } from '@/engine/artex';

const lessonOf = (body: string, head = '') =>
  lessonSchema.parse(
    compileLesson(`lesson "L" {\n${head}\n  slide "s" {\n    id: "s"\n${body}\n  }\n}`)
  );
const slideOf = (body: string, head = '') => lessonOf(body, head).slides[0];
const failing = (body: string) => () => slideOf(body);

const SOLVE = `    worked "Solve $2x + 3 = 11$" {
      step "2x + 3 = 11"
      step "2x = \\new{8}" { why: "Take 3 from both sides" }
      step "x = \\new{4}" { why: "Halve both sides" }
      > Check: $2 \\cdot 4 + 3 = 11$.
    }`;

describe('worked', () => {
  it('compiles to a block with its title, steps and closing text', () => {
    expect(slideOf(SOLVE).body).toEqual([
      {
        kind: 'worked',
        title: 'Solve $2x + 3 = 11$',
        steps: [
          { tex: '2x + 3 = 11' },
          { tex: '2x = \\textcolor{primary}{8}', why: 'Take 3 from both sides' },
          { tex: 'x = \\textcolor{primary}{4}', why: 'Halve both sides' },
        ],
        text: 'Check: $2 \\cdot 4 + 3 = 11$.',
      },
    ]);
  });

  it('needs no title and no closing text', () => {
    expect(slideOf('    worked {\n      step "a = b"\n      step "b = c"\n    }').body).toEqual([
      { kind: 'worked', steps: [{ tex: 'a = b' }, { tex: 'b = c' }] },
    ]);
  });

  it('sits in the body where it was written', () => {
    const slide = slideOf(`    > Before.\n${SOLVE}\n    > After.`);
    expect(slide.body!.map((b) => b.kind)).toEqual(['prose', 'worked', 'prose']);
  });

  it('folds detail steps under a step, with commas or new lines between props', () => {
    const slide = slideOf(`    worked {
      step "f'(x) = 6x + 0" {
        why: "Term by term"
        detail {
          step "(3x^2)' = 6x" { why: "Power rule" }
          step "(1)' = 0"
        }
      }
      step "= 6x" { why: "Drop the zero", detail { step "6x + 0 = 6x" } }
    }`);
    expect(slide.body![0]).toMatchObject({
      steps: [
        {
          tex: "f'(x) = 6x + 0",
          why: 'Term by term',
          detail: [{ tex: "(3x^2)' = 6x", why: 'Power rule' }, { tex: "(1)' = 0" }],
        },
        { tex: '= 6x', why: 'Drop the zero', detail: [{ tex: '6x + 0 = 6x' }] },
      ],
    });
  });

  it('tints the title, the reasons and the text but leaves the math alone', () => {
    const slide = slideOf(
      `    worked "the [current]{flow}" {
      step "\\\\textcolor{current}{I} = 2" { why: "a [word]{flow}", detail { step "x" { why: "[deep]{flow}" } } }
      step "= 2"
      > the [end]{flow}
    }
    > A [word]{flow} in prose.`,
      '  role flow = accent'
    );
    const [worked, prose] = slide.body!;
    const tint = (prose as { text: string }).text.match(/\{([\w:]+)\}/)![1];
    expect(worked).toMatchObject({
      title: `the [current]{${tint}}`,
      steps: [
        {
          tex: '\\textcolor{current}{I} = 2',
          why: `a [word]{${tint}}`,
          detail: [{ why: `[deep]{${tint}}` }],
        },
        { tex: '= 2' },
      ],
      text: `the [end]{${tint}}`,
    });
  });

  it('reads out in slideProse and fills remembered answers into its text, never its math', () => {
    const lesson = lessonOf(`    quiz {
      ask "Pick"
      * "amps"
      - "volts"
    }
  }
  slide "t" {
    id: "t"
    worked "In \${answer(\\"s\\")}" {
      step "x = 1" { why: "you said \${answer(\\"s\\")}", detail { step "y" { why: "still \${answer(\\"s\\")}" } } }
      step "= 2"
      > done with \${answer("s")}
    }`);
    const [s, t] = lesson.slides;
    expect(slideProse(t)).toContain('$x = 1$');
    expect(slideProse(t)).toContain('still ${answer("s")}');
    const filled = withMemory(t, remember(emptyMemory(), s, 0));
    expect(filled.body![0]).toMatchObject({
      title: 'In amps',
      steps: [
        { tex: 'x = 1', why: 'you said amps', detail: [{ why: 'still amps' }] },
        { tex: '= 2' },
      ],
      text: 'done with amps',
    });
  });

  it.each([
    ['    worked "" {\n      step "a"\n      step "b"\n    }', /empty title/],
    ['    worked {\n      step "a = b"\n    }', /at least two steps/],
    ['    worked {\n      step "$a$"\n      step "b"\n    }', /leave out the \$/],
    ['    worked {\n      step " "\n      step "b"\n    }', /has no math/],
    ['    worked {\n      step "\\new 6x"\n      step "b"\n    }', /\\new needs braces/],
    ['    worked {\n      step "a" { why: " " }\n      step "b"\n    }', /why: is empty/],
    [
      '    worked {\n      step "a" { detail { } }\n      step "b"\n    }',
      /at least one step inside/,
    ],
    [
      '    worked {\n      step "a" { detail { step "b" { detail { step "c" } } } }\n      step "d"\n    }',
      /keep it to one level/,
    ],
    [
      '    worked {\n      step "a" { why: "x", why: "y" }\n      step "b"\n    }',
      /already has a why/,
    ],
    [
      '    worked {\n      step "a" { units: "x" }\n      step "b"\n    }',
      /in step; it holds why:/,
    ],
    ['    worked {\n      tex: "a"\n    }', /in worked; it holds step lines/],
    ['    worked {\n      step "a"\n      > done\n      step "b"\n    }', /go after the last step/],
  ])('refuses %j', (body, error) => {
    expect(failing(body)).toThrow(error);
  });
});

describe('splitRelation', () => {
  it.each([
    ['2x + 3 = 11', { lhs: '2x + 3', rel: '=', rhs: '11' }],
    ['= 4(3x^2 + 1)^3', { lhs: '', rel: '=', rhs: '4(3x^2 + 1)^3' }],
    ['x \\le 3', { lhs: 'x', rel: '\\le', rhs: '3' }],
    ['a \\Rightarrow b = c', { lhs: 'a', rel: '\\Rightarrow', rhs: 'b = c' }],
    ['\\frac{a=b}{2} > 1', { lhs: '\\frac{a=b}{2}', rel: '>', rhs: '1' }],
    [
      '\\begin{cases} x = 1 \\end{cases} \\iff y',
      { lhs: '\\begin{cases} x = 1 \\end{cases}', rel: '\\iff', rhs: 'y' },
    ],
    ['\\left(x\\right) = 2', { lhs: '\\left(x\\right)', rel: '=', rhs: '2' }],
    ['+6\\ \\Rightarrow +4', { lhs: '+6', rel: '\\Rightarrow', rhs: '+4' }],
    ['a\\, = b', { lhs: 'a', rel: '=', rhs: 'b' }],
    ['a\\; \\le b', { lhs: 'a', rel: '\\le', rhs: 'b' }],
    ['a \\quad \\Rightarrow b', { lhs: 'a', rel: '\\Rightarrow', rhs: 'b' }],
    ['a\\qquad\\ \\iff b', { lhs: 'a', rel: '\\iff', rhs: 'b' }],
    ['a \\\\ = b', { lhs: 'a \\\\', rel: '=', rhs: 'b' }],
  ])('splits %j', (tex, parts) => {
    expect(splitRelation(tex)).toEqual(parts);
  });

  it('leaves a line with no relation whole, and never splits inside a command name', () => {
    expect(splitRelation('(3x^2 + 1)^4')).toBeNull();
    expect(splitRelation('\\left( \\lefteqn{x} \\right)')).toBeNull();
    expect(splitRelation('\\{ 1 \\}')).toBeNull();
  });
});

describe('a step in arabic notation', () => {
  it('renders as artex with its highlight, never falling back', () => {
    const r = arabicMath('\\displaystyle 2x = \\textcolor{primary}{8}', false);
    expect(r.fallback).toBe(false);
    expect(r.html).toContain('color:var(--scene-primary)');
  });
});

describe('lowerNew', () => {
  it('colours what changed and refuses a bare \\new', () => {
    expect(lowerNew('2x = \\new{8} + \\new {1}')).toBe(
      '2x = \\textcolor{primary}{8} + \\textcolor{primary}{1}'
    );
    expect(lowerNew('\\newline x')).toBe('\\newline x');
    expect(lowerNew('\\new 8')).toBeNull();
    expect(lowerNew('\\new{8}')).toBe('\\textcolor{primary}{8}');
  });
});
