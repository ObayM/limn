import { describe, it, expect } from 'vitest';
import { displayFractions, proseBlocks } from '@/engine/prose';
import { compileLesson } from '@/engine/lang';
import { lessonSchema, slideProse } from '@/engine/ir/lesson';
import { verifyLesson } from '@/engine/verify';

const only = (text: string) => {
  const blocks = proseBlocks(text);
  expect(blocks).toHaveLength(1);
  return blocks[0];
};

describe('paragraphs', () => {
  it('splits on blank lines and keeps a single line break inside a paragraph', () => {
    expect(proseBlocks('one\ntwo\n\nthree')).toEqual([
      { kind: 'p', text: 'one\ntwo' },
      { kind: 'p', text: 'three' },
    ]);
  });

  it('turns a paragraph that is only display math into a math block', () => {
    expect(proseBlocks('before\n\n$$x^2 + 1$$\n\nafter')).toEqual([
      { kind: 'p', text: 'before' },
      { kind: 'math', tex: 'x^2 + 1' },
      { kind: 'p', text: 'after' },
    ]);
  });

  it('leaves display math inside a sentence as text', () => {
    expect(only('so $$x$$ holds')).toEqual({ kind: 'p', text: 'so $$x$$ holds' });
  });

  it('yields nothing for empty text', () => {
    expect(proseBlocks('')).toEqual([]);
    expect(proseBlocks('\n\n')).toEqual([]);
  });
});

describe('bullet lists', () => {
  it('reads a run of "- " lines as one list', () => {
    expect(only('- one\n- two\n- three')).toEqual({
      kind: 'list',
      ordered: false,
      start: 1,
      items: ['one', 'two', 'three'],
    });
  });

  it('needs the space after the dash', () => {
    expect(only('-3 is negative\n-4 too')).toEqual({ kind: 'p', text: '-3 is negative\n-4 too' });
  });

  it('never reads a star as a bullet', () => {
    expect(only('* one\n* two')).toEqual({ kind: 'p', text: '* one\n* two' });
  });

  it('keeps inline markup in the item text untouched', () => {
    const list = only('- $I$ in **amperes**\n- [fast]{danger} and slow');
    expect(list).toMatchObject({ items: ['$I$ in **amperes**', '[fast]{danger} and slow'] });
  });

  it('keeps memory references in an item as written', () => {
    const list = only('- you said ${answer("guess")}\n- it was ${recall("h")}');
    expect(list).toMatchObject({
      items: ['you said ${answer("guess")}', 'it was ${recall("h")}'],
    });
  });

  it('is not fooled by a dash that starts a line inside open math', () => {
    expect(only('so $$a\n- b\n= c$$ done')).toEqual({
      kind: 'p',
      text: 'so $$a\n- b\n= c$$ done',
    });
  });
});

describe('numbered lists', () => {
  it('reads "1. " lines as an ordered list that starts where it says', () => {
    expect(only('1. a\n2. b')).toEqual({
      kind: 'list',
      ordered: true,
      start: 1,
      items: ['a', 'b'],
    });
    expect(only('3. c\n4. d')).toMatchObject({ ordered: true, start: 3, items: ['c', 'd'] });
  });

  it('needs a space after the full stop, so a decimal is not an item', () => {
    expect(only('1.5 is bigger')).toEqual({ kind: 'p', text: '1.5 is bigger' });
  });

  it('keeps a bullet run and a numbered run as separate lists', () => {
    expect(proseBlocks('- a\n- b\n1. c\n2. d')).toEqual([
      { kind: 'list', ordered: false, start: 1, items: ['a', 'b'] },
      { kind: 'list', ordered: true, start: 1, items: ['c', 'd'] },
    ]);
  });

  it('keeps two lists split by a blank line apart, so the second can carry on counting', () => {
    expect(proseBlocks('1. a\n\n2. b')).toEqual([
      { kind: 'list', ordered: true, start: 1, items: ['a'] },
      { kind: 'list', ordered: true, start: 2, items: ['b'] },
    ]);
  });
});

describe('lists next to prose', () => {
  it('splits a lead-in sentence from the list that follows it, no blank line needed', () => {
    expect(proseBlocks('Three things hold:\n1. a\n2. b')).toEqual([
      { kind: 'p', text: 'Three things hold:' },
      { kind: 'list', ordered: true, start: 1, items: ['a', 'b'], tight: true },
    ]);
  });

  it('does not mark a list tight when it opens the chunk or follows a blank line', () => {
    const [, list] = proseBlocks('lead\n\n- a\n- b');
    expect(list).toEqual({ kind: 'list', ordered: false, start: 1, items: ['a', 'b'] });
  });

  it('ends the list at the first line that is not an item and starts a paragraph', () => {
    expect(proseBlocks('- a\n- b\nThat is all.')).toEqual([
      { kind: 'list', ordered: false, start: 1, items: ['a', 'b'] },
      { kind: 'p', text: 'That is all.' },
    ]);
  });

  it('can sandwich a list between two sentences', () => {
    expect(proseBlocks('Before:\n- a\nAfter.')).toEqual([
      { kind: 'p', text: 'Before:' },
      { kind: 'list', ordered: false, start: 1, items: ['a'], tight: true },
      { kind: 'p', text: 'After.' },
    ]);
  });
});

describe('continuation lines', () => {
  it('folds a line indented by two spaces into the item above', () => {
    expect(only('- first\n  still first\n- second')).toMatchObject({
      items: ['first\nstill first', 'second'],
    });
  });

  it('folds a tab-indented line the same way', () => {
    expect(only('1. first\n\tstill first\n2. second')).toMatchObject({
      items: ['first\nstill first', 'second'],
    });
  });

  it('does not nest: an indented marker is just more text for the item', () => {
    expect(only('- outer\n  - inner')).toMatchObject({ items: ['outer\n- inner'] });
  });

  it('treats an unindented plain line as the end of the list', () => {
    expect(proseBlocks('- a\nplain')).toHaveLength(2);
  });

  it('reads a list whose markers are indented, and continues an item two spaces deeper', () => {
    expect(proseBlocks('Steps:\n  - a\n    still a\n  - b')).toEqual([
      { kind: 'p', text: 'Steps:' },
      { kind: 'list', ordered: false, start: 1, items: ['a\nstill a', 'b'], tight: true },
    ]);
  });

  it('takes a marker after one leading space as a new item, not a continuation', () => {
    expect(only(' - a\n - b')).toMatchObject({ items: ['a', 'b'] });
    expect(only('- a\n - b')).toMatchObject({ items: ['a', 'b'] });
  });

  it('leaves a marker indented four or more spaces as text', () => {
    expect(only('    - a')).toEqual({ kind: 'p', text: '- a' });
  });

  it('skips an empty marker inside a list instead of breaking the list in two', () => {
    expect(only('- a\n-\n- c')).toMatchObject({ items: ['a', 'c'] });
    expect(only('1. a\n2. \n3. c')).toMatchObject({ items: ['a', 'c'] });
  });

  it('does not treat an indented line in a paragraph as anything special', () => {
    expect(only('text\n  more text')).toEqual({ kind: 'p', text: 'text\n  more text' });
  });

  it('keeps a line that continues open math inside the item', () => {
    expect(only('- $a +\nb$ done\n- next')).toMatchObject({ items: ['$a +\nb$ done', 'next'] });
  });
});

describe('tables', () => {
  it('reads a header, a delimiter row and body rows', () => {
    expect(only('| base | slope |\n|---|---|\n| $2$ | $0.693$ |\n| $e$ | $1$ |')).toEqual({
      kind: 'table',
      head: ['base', 'slope'],
      align: [null, null],
      rows: [
        ['$2$', '$0.693$'],
        ['$e$', '$1$'],
      ],
    });
  });

  it('takes alignment from the delimiter row as logical start, center and end', () => {
    expect(only('| a | b | c | d |\n|:--|:-:|--:|---|\n| 1 | 2 | 3 | 4 |')).toMatchObject({
      align: ['start', 'center', 'end', null],
    });
  });

  it('has no header when the second line is not a delimiter row', () => {
    expect(only('| 1 | 2 |\n| 3 | 4 |')).toEqual({
      kind: 'table',
      head: null,
      align: [null, null],
      rows: [
        ['1', '2'],
        ['3', '4'],
      ],
    });
  });

  it('allows a header with no body rows', () => {
    expect(only('| a | b |\n|---|---|')).toMatchObject({ head: ['a', 'b'], rows: [] });
  });

  it('does not split a cell on a pipe inside inline or display math', () => {
    expect(only('| value | size |\n|---|---|\n| $|x|$ | $$|y|$$ |')).toMatchObject({
      rows: [['$|x|$', '$$|y|$$']],
    });
  });

  it('keeps a norm bar escaped inside math as the tex command', () => {
    expect(only('| a | b |\n| $\\|v\\|$ | 2 |')).toMatchObject({
      rows: [
        ['a', 'b'],
        ['$\\|v\\|$', '2'],
      ],
    });
  });

  it('turns an escaped pipe outside math into a literal pipe in the cell', () => {
    expect(only('| a | b |\n|---|---|\n| x \\| y | z |')).toMatchObject({
      rows: [['x | y', 'z']],
    });
  });

  it('does not count an escaped pipe at the end of a line as the closing pipe', () => {
    expect(only('| a | b \\|\n| c | d |')).toEqual({
      kind: 'p',
      text: '| a | b \\|\n| c | d |',
    });
  });

  it('pads ragged rows to the widest row', () => {
    expect(only('| a | b | c |\n|---|---|---|\n| 1 |\n| 1 | 2 | 3 | 4 |')).toMatchObject({
      head: ['a', 'b', 'c', ''],
      align: [null, null, null, null],
      rows: [
        ['1', '', '', ''],
        ['1', '2', '3', '4'],
      ],
    });
  });

  it('does not grow a column for a delimiter row that is wider than the table', () => {
    expect(only('| a | b |\n|-|-|-|\n| 1 | 2 |')).toMatchObject({
      head: ['a', 'b'],
      align: [null, null],
      rows: [['1', '2']],
    });
  });

  it('keeps empty cells', () => {
    expect(only('| a | b |\n|---|---|\n| [x]{primary} | |')).toMatchObject({
      rows: [['[x]{primary}', '']],
    });
  });

  it('leaves a single |...| line as a paragraph, so an absolute value stays text', () => {
    expect(only('|x| is a distance')).toEqual({ kind: 'p', text: '|x| is a distance' });
    expect(only('|x|')).toEqual({ kind: 'p', text: '|x|' });
  });

  it('needs every line to start and end with a pipe', () => {
    expect(only('| a | b |\nnot a row')).toEqual({ kind: 'p', text: '| a | b |\nnot a row' });
  });

  it('sits tight under its lead-in sentence and ends at the first plain line', () => {
    const blocks = proseBlocks('Compare:\n| a | b |\n|---|---|\n| 1 | 2 |\nSee?');
    expect(blocks.map((b) => b.kind)).toEqual(['p', 'table', 'p']);
    expect(blocks[1]).toMatchObject({ tight: true });
  });

  it('keeps the "---" of a later row as ordinary cell text', () => {
    expect(only('| a | b |\n|---|---|\n| --- | x |')).toMatchObject({ rows: [['---', 'x']] });
  });
});

describe('tables and lists together', () => {
  it('ends a list at a table and a table at a list item', () => {
    const blocks = proseBlocks('- a\n- b\n| x | y |\n| 1 | 2 |\n1. c');
    expect(blocks.map((b) => b.kind)).toEqual(['list', 'table', 'list']);
  });
});

describe('memory references inside math', () => {
  it('does not take the dollar of a reference for the end of the math around it', () => {
    expect(only('- $f(x) = ${answer("a")}$\n- b')).toMatchObject({
      items: ['$f(x) = ${answer("a")}$', 'b'],
    });
  });
});

describe('memory references in a table', () => {
  it('does not split a cell on a pipe inside a reference or take its dollar for math', () => {
    expect(only('| you | said |\n|---|---|\n| ${answer("a|b")} | $x$ |')).toMatchObject({
      rows: [['${answer("a|b")}', '$x$']],
    });
  });
});

describe('the other readers of prose', () => {
  const lessonOf = (body: string, title = 'ش') =>
    lessonSchema.parse(
      compileLesson(
        `lesson "L" {\n  role speed = accent\n  slide "${title}" {\n    id: "s1"\n${body}\n  }\n}`
      )
    );
  const codes = (body: string, title?: string) =>
    verifyLesson(lessonOf(body, title)).map((f) => f.code);

  const arabicBlocks = `    > خطوات الحل:
    > 1. اضرب في $2$
    > 2. اطرح $3$
    > - الأولى
    > - التانية
    >
    > | الأساس | القيمة |
    > |:--|--:|
    > | $2$ | $0.693$ |
    > | $e$ | $1$ \\| |`;

  it('does not flag list markers, a delimiter row or a pipe as latin in arabic text', () => {
    expect(codes(arabicBlocks)).not.toContain('V_AR_LATIN');
  });

  it('still flags a latin letter sitting in an item or a cell', () => {
    expect(codes('    > خطوات:\n    > - الظل خلف B تمامًا')).toContain('V_AR_LATIN');
    expect(codes('    > | أ | ب |\n    > |---|---|\n    > | الظل B | $1$ |')).toContain(
      'V_AR_LATIN'
    );
  });

  it('colours a role written inside an item or a cell', () => {
    const slide = lessonOf(`    > - the [fast]{speed} one
    > - the slow one
    >
    > | what | note |
    > |---|---|
    > | [fast]{speed} | $v$ |`).slides[0];
    const [list, table] = proseBlocks(slideProse(slide));
    expect(list).toMatchObject({ items: ['the [fast]{accent:speed} one', 'the slow one'] });
    expect(table).toMatchObject({ rows: [['[fast]{accent:speed}', '$v$']] });
  });

  it('does not count the 1. 2. 3. markers of a list as numbers on screen', () => {
    const numeric = (prose: string) => `    ${prose}
    numeric {
      ask "How many steps?"
      answer: 3
    }`;
    const list = '> Steps:\n    > 1. first\n    > 2. second\n    > 3. third';
    expect(codes(numeric(list), 'steps')).not.toContain('V_ANSWER_ON_SCREEN');
  });

  it('does count a number a student could read straight off a table cell', () => {
    const cell = `    > | steps |\n    > |---|\n    > | 3 |
    numeric {
      ask "How many steps?"
      answer: 3
    }`;
    expect(codes(cell, 'steps')).toContain('V_ANSWER_ON_SCREEN');
  });
});

describe('full-size fractions', () => {
  it('sets a fraction display size', () => {
    expect(displayFractions(String.raw`x = \frac{1}{2}`)).toBe(String.raw`x = \dfrac{1}{2}`);
  });

  it('sets a fraction inside a fraction full size too', () => {
    expect(displayFractions(String.raw`\frac{\frac{a}{b}}{c}`)).toBe(
      String.raw`\dfrac{\dfrac{a}{b}}{c}`
    );
  });

  it('leaves a fraction in an exponent or a subscript small', () => {
    for (const tex of [
      String.raw`e^{-\frac{x}{2}}`,
      String.raw`x_{\frac{1}{2}}`,
      String.raw`e^\frac12`,
      String.raw`e^{x + \sqrt{\frac{1}{2}}}`,
    ])
      expect(displayFractions(tex)).toBe(tex);
  });

  it('goes back to full size once the exponent closes', () => {
    expect(displayFractions(String.raw`e^{x}\frac{1}{2}`)).toBe(String.raw`e^{x}\dfrac{1}{2}`);
  });

  it('does not count an escaped brace as a group', () => {
    expect(displayFractions(String.raw`e^{\} \frac{1}{2}}`)).toBe(String.raw`e^{\} \frac{1}{2}}`);
    expect(displayFractions(String.raw`\left\{ \frac{1}{2} \right.`)).toBe(
      String.raw`\left\{ \dfrac{1}{2} \right.`
    );
  });

  it('keeps a size the author already picked', () => {
    for (const tex of [String.raw`\tfrac{1}{2}`, String.raw`\dfrac{1}{2}`, String.raw`\fracx`])
      expect(displayFractions(tex)).toBe(tex);
  });
});
