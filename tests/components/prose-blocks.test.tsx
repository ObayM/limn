import React from 'react';
import { describe, it, expect } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { compileLesson } from '@/engine/lang';
import { lessonSchema, type SlideIR } from '@/engine/ir/lesson';
import RichText from '@/components/lesson/RichText';
import SlideView from '@/components/lesson/SlideView';
import { MathNotationProvider } from '@/engine/artex/context';

const slideOf = (body: string) =>
  lessonSchema.parse(compileLesson(`lesson "L" {\n  slide "s" {\n    id: "s"\n${body}\n  }\n}`))
    .slides[0];

const view = (slide: Partial<SlideIR>) => (
  <SlideView
    slide={slide}
    value={null}
    checked={false}
    correct={null}
    onChange={() => {}}
    goalsMet={[]}
    onScopeChange={() => {}}
  />
);

const blocks = (src: string) => render(<RichText blocks>{src}</RichText>).container;

describe('lists', () => {
  it('renders dash lines as a ul with one li per item, markup and math included', () => {
    const c = blocks('Bearings:\n- from **north**\n- $I$ in amperes');
    const items = c.querySelectorAll('ul > li');
    expect(items).toHaveLength(2);
    expect(items[0].querySelector('strong')?.textContent).toBe('north');
    expect(items[1].querySelector('.katex')).not.toBeNull();
    expect(c.textContent).not.toContain('- ');
    expect(c.querySelector('ul')!.className).toContain('list-disc');
  });

  it('renders numbered lines as an ol that starts where the text starts', () => {
    const c = blocks('3. c\n4. d');
    const ol = c.querySelector('ol')!;
    expect(ol.getAttribute('start')).toBe('3');
    expect(ol.querySelectorAll('li')).toHaveLength(2);
    expect(ol.style.listStyleType).toBe('decimal');
  });

  it('leaves out the start attribute for a list that begins at one', () => {
    expect(blocks('1. a\n2. b').querySelector('ol')!.hasAttribute('start')).toBe(false);
  });

  it('keeps the lead-in sentence as its own paragraph above a closer list', () => {
    const c = blocks('Three things hold:\n1. a\n2. b');
    const [lead, list] = Array.from(c.firstElementChild!.children);
    expect(lead.tagName).toBe('P');
    expect(list.tagName).toBe('OL');
    expect(list.className).toContain('mt-2');
  });

  it('keeps the usual gap after a blank line', () => {
    const list = blocks('Lead\n\n- a\n- b').querySelector('ul')!;
    expect(list.className).toContain('mt-4');
    expect(list.className).not.toContain('mt-2');
  });

  it('runs roles through the items', () => {
    const c = blocks('- [fast]{danger:speed} one\n- [slow]{primary} two');
    expect(c.querySelector('li [data-role="speed"]')?.textContent).toBe('fast');
    expect(c.querySelectorAll('li span.font-semibold')).toHaveLength(2);
  });

  it('numbers with arabic-indic digits under the arabic notation and decimal otherwise', () => {
    const ar = render(
      <MathNotationProvider notation="ar">
        <RichText blocks>{'1. أ\n2. ب'}</RichText>
      </MathNotationProvider>
    ).container;
    expect(ar.querySelector('ol')!.style.listStyleType).toBe('arabic-indic');
    expect(blocks('1. a\n2. b').querySelector('ol')!.style.listStyleType).toBe('decimal');
  });
});

describe('tables', () => {
  const src = '| base | slope |\n|:--|--:|\n| $2$ | $0.693$ |\n| $e$ | $1$ |';

  it('renders a header with column scopes, a body, and math in the cells', () => {
    const c = blocks(src);
    const heads = c.querySelectorAll('thead th');
    expect(heads).toHaveLength(2);
    heads.forEach((th) => expect(th.getAttribute('scope')).toBe('col'));
    expect(c.querySelectorAll('tbody tr')).toHaveLength(2);
    expect(c.querySelectorAll('tbody td .katex')).toHaveLength(4);
    expect(c.textContent).not.toContain('|');
  });

  it('aligns by logical start, center and end so right-to-left mirrors it', () => {
    const c = blocks('| a | b | c |\n|:--|:-:|--:|\n| 1 | 2 | 3 |');
    const classes = Array.from(c.querySelectorAll('tbody td')).map((td) => td.className);
    expect(classes[0]).toContain('text-start');
    expect(classes[1]).toContain('text-center');
    expect(classes[2]).toContain('text-end');
  });

  it('has no thead when there is no delimiter row', () => {
    const c = blocks('| 1 | 2 |\n| 3 | 4 |');
    expect(c.querySelector('thead')).toBeNull();
    expect(c.querySelectorAll('tbody tr')).toHaveLength(2);
  });

  it('scrolls sideways inside its own wrapper', () => {
    const wrapper = blocks(src).querySelector('table')!.parentElement!;
    expect(wrapper.className).toContain('overflow-x-auto');
  });

  it('gives a column of long text a floor, so a wide table scrolls instead of crushing it', () => {
    const c = blocks(
      '| n | what it means |\n|---|---|\n| $1$ | a sentence long enough to need the room |\n| $2$ | short |'
    );
    const cells = [...c.querySelectorAll('tbody tr:first-child td')];
    expect(cells[0].className).not.toContain('min-w');
    expect(cells[1].className).toContain('min-w-[11rem]');
    expect(c.querySelector('th:nth-child(2)')!.className).toContain('min-w-[11rem]');
  });

  it('does not count tex towards a long cell', () => {
    const c = blocks('| f |\n|---|\n| $\\dfrac{x^2 + 1}{x - 1} + \\dfrac{1}{x^2}$ |\n| $x$ |');
    expect(c.querySelector('td')!.className).not.toContain('min-w');
  });

  it('shows a literal pipe from an escaped one', () => {
    const c = blocks('| a | b |\n|---|---|\n| x \\| y | z |');
    expect(c.querySelector('tbody td')?.textContent).toBe('x | y');
  });

  it('leaves an absolute value in a sentence as text', () => {
    const c = blocks('|x| is a distance');
    expect(c.querySelector('table')).toBeNull();
    expect(c.textContent).toBe('|x| is a distance');
  });
});

describe('the blocks opt-in', () => {
  it('leaves the markup of plain text alone without it', () => {
    const { container } = render(<RichText>{'- a\n- b'}</RichText>);
    expect(container.querySelector('ul')).toBeNull();
    expect(container.innerHTML).toBe('<span class="rich-text">- a\n- b</span>');
  });

  it('does not build a table without it', () => {
    const { container } = render(<RichText>{'| a | b |\n|---|---|\n| 1 | 2 |'}</RichText>);
    expect(container.querySelector('table')).toBeNull();
    expect(container.querySelector('span.rich-text')).not.toBeNull();
  });

  it('renders paragraphs the way it always did', () => {
    const out = render(<RichText className="x">{'one\n\ntwo\n\n$$a$$'}</RichText>).container
      .firstElementChild!;
    expect(out.tagName).toBe('DIV');
    expect(out.children[0].outerHTML).toBe('<p class="">one</p>');
    expect(out.children[1].outerHTML).toBe('<p class="mt-4">two</p>');
    expect(out.children[2].className).toBe('math-display mt-5 text-center');
  });

  it('puts every display formula in its own scroller, so a wide one cannot widen the page', () => {
    const lone = render(<RichText>{'so $$a = b$$ holds'}</RichText>).container;
    expect(lone.querySelector('.katex-display')!.parentElement!.className).toBe('math-display');

    const block = blocks('first\n\n$$a = b$$\n\nlast');
    expect(block.querySelector('.katex-display')!.parentElement!.className).toContain(
      'math-display'
    );
  });

  it('returns the same single span for one plain paragraph with it on', () => {
    const off = render(<RichText className="x">{'just a sentence $a$.'}</RichText>).container
      .innerHTML;
    const on = render(
      <RichText blocks className="x">
        {'just a sentence $a$.'}
      </RichText>
    ).container.innerHTML;
    expect(on).toBe(off);
    expect(on.startsWith('<span')).toBe(true);
  });

  it('keeps a quiz option that reads like a list item as plain text inside its button', () => {
    const slide = slideOf(`    quiz {
      ask "Which move?"
      * "1. e4"
      - "- 3"
    }`);
    const { container } = render(view(slide));
    expect(container.querySelector('ol, ul')).toBeNull();
    const buttons = Array.from(container.querySelectorAll('button'));
    expect(buttons.some((b) => b.textContent?.includes('1. e4'))).toBe(true);
    expect(buttons.some((b) => b.textContent?.includes('- 3'))).toBe(true);
  });

  it('keeps list-looking text in a prompt and an explanation plain too', () => {
    const slide = slideOf(`    quiz {
      ask "- not a list"
      * "a"
      - "b"
      ! "1. not a list either"
    }`);
    const { container } = render(
      <SlideView
        slide={slide}
        value={0}
        checked
        correct
        onChange={() => {}}
        goalsMet={[]}
        onScopeChange={() => {}}
      />
    );
    expect(container.textContent).toContain('- not a list');
    expect(container.textContent).toContain('1. not a list either');
    expect(container.querySelector('ol, ul')).toBeNull();
  });
});

describe('in a slide', () => {
  it('turns prose lines into a list and a table', () => {
    const slide = slideOf(`    > Steps:
    > 1. first
    > 2. second
    >
    > | a | b |
    > |---|---|
    > | 1 | 2 |`);
    const { container } = render(view(slide));
    expect(container.querySelectorAll('ol > li')).toHaveLength(2);
    expect(container.querySelectorAll('table tbody tr')).toHaveLength(1);
  });

  it('renders a list and a table inside a callout at the callout size', () => {
    const slide = slideOf(`    definition "Current" {
      > Charge per second:
      > - $I$ in amperes
      > - $Q$ in coulombs
      >
      > | unit | symbol |
      > |---|---|
      > | amp | A |
    }`);
    const { container } = render(view(slide));
    const text = container.querySelector('aside .rich-text.read')!;
    expect(text.querySelectorAll('ul > li')).toHaveLength(2);
    expect(text.querySelectorAll('table th')).toHaveLength(2);
  });

  it('renders them inside a folded more box once it is open', () => {
    const slide = slideOf(`    more "Stuck?" {
      > Try these:
      > 1. draw it
      > 2. label it
    }`);
    render(view(slide));
    expect(document.querySelector('ol')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Stuck?' }));
    expect(document.querySelectorAll('ol > li')).toHaveLength(2);
  });
});
