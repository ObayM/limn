import React from 'react';
import { afterEach, describe, it, expect, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { renderToStaticMarkup } from 'react-dom/server';
import { compileLesson } from '@/engine/lang';
import { lessonSchema, type SlideIR } from '@/engine/ir/lesson';
import SlideView from '@/components/lesson/SlideView';
import LessonNotation from '@/components/lesson/LessonNotation';
import { LocaleProvider } from '@/components/i18n/LocaleProvider';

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

const SOLVE = slideOf(`    worked "Solve it" {
      step "2x + 3 = 11"
      step "2x = \\new{8}" { why: "Take 3 from both sides" }
      step "x = 4" {
        why: "Halve both sides"
        detail {
          step "8 / 2 = 4" { why: "Half of eight" }
        }
      }
      > Check it.
    }`);

const rows = (c: HTMLElement) => c.querySelectorAll('figure > div > ol > li');

describe('a worked solution on a slide', () => {
  it('starts on the first step and reveals one more per tap', () => {
    const { container } = render(view(SOLVE));
    expect(container.querySelector('figcaption')!.textContent).toBe('Solve it');
    expect(rows(container)).toHaveLength(1);
    expect(screen.queryByText('Take 3 from both sides')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Next step' }));
    expect(rows(container)).toHaveLength(2);
    expect(screen.getByText('Take 3 from both sides')).toBeTruthy();
    expect(screen.queryByText('Check it.')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Show all steps' })).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Next step' }));
    expect(rows(container)).toHaveLength(3);
    expect(screen.queryByRole('button', { name: 'Next step' })).toBeNull();
    expect(screen.getByText('Check it.')).toBeTruthy();
  });

  it('renders on the server with only the first step out', () => {
    const html = renderToStaticMarkup(view(SOLVE));
    expect(html).toContain('Next step');
    expect(html).not.toContain('Take 3 from both sides');
  });

  it('shows every step at once on show all', () => {
    const { container } = render(view(SOLVE));
    fireEvent.click(screen.getByRole('button', { name: 'Show all steps' }));
    expect(rows(container)).toHaveLength(3);
    expect(screen.getByText('Check it.')).toBeTruthy();
  });

  it('lines a step up on its relation and colours what changed', () => {
    const { container } = render(view(SOLVE));
    fireEvent.click(screen.getByRole('button', { name: 'Show all steps' }));
    const second = rows(container)[1];
    const [lhs, rel, rhs] = second.querySelector('div[dir="ltr"]')!.children;
    expect(lhs.textContent).toContain('2x');
    expect(rel.textContent).toContain('=');
    expect(rhs.querySelector('[style*="--scene-primary"]')!.textContent).toContain('8');
  });

  it('keeps the detail folded until it is opened', () => {
    render(view(SOLVE));
    fireEvent.click(screen.getByRole('button', { name: 'Show all steps' }));
    const toggle = screen.getByRole('button', { name: 'Show the steps in between' });
    expect(screen.queryByText('Half of eight')).toBeNull();
    fireEvent.click(toggle);
    expect(screen.getByText('Half of eight')).toBeTruthy();
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    fireEvent.click(screen.getByRole('button', { name: 'Hide them' }));
    expect(screen.queryByText('Half of eight')).toBeNull();
  });

  it('runs the math right to left in book notation', () => {
    const { container } = render(
      <LocaleProvider lang="ar">
        <LessonNotation lang="ar" subject="math">
          {view(SOLVE)}
        </LessonNotation>
      </LocaleProvider>
    );
    expect(container.querySelector('figure div[dir="rtl"] math.artex')).not.toBeNull();
    expect(screen.getByRole('button', { name: 'الخطوة التالية' })).toBeTruthy();
  });

  it('keeps latin math left to right on an arabic page, and its notes right to left', () => {
    const { container } = render(
      <LocaleProvider lang="ar">
        <LessonNotation lang="ar" subject="physics">
          {view(SOLVE)}
        </LessonNotation>
      </LocaleProvider>
    );
    fireEvent.click(screen.getByRole('button', { name: 'اعرض كل الخطوات' }));
    expect(container.querySelector('figure ol')!.getAttribute('dir')).toBe('ltr');
    expect(screen.getByText('Take 3 from both sides').closest('[dir]')!.getAttribute('dir')).toBe(
      'rtl'
    );
  });
});

describe('a ladder wider than its box', () => {
  const LADDER = slideOf(`    worked {
      step "aaaaaaaaaa = bbbbbbbbbb"
      step "cccccccccccccccccccccccc = dddddddddddddddddddddddd + eeeeeeeeeeeeeeeeeeee"
      step "x = 4"
    }`);

  const sized = (room: number) => {
    class Watch {
      constructor(private run: () => void) {}
      observe() {
        this.run();
      }
      disconnect() {}
    }
    vi.stubGlobal('ResizeObserver', Watch);
    const fitOf = (el: HTMLElement) =>
      Number(el.closest('ol')!.style.getPropertyValue('--ladder-fit') || 1);
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(room);
    vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockImplementation(function (
      this: HTMLElement
    ) {
      const cell = this.dataset.cell;
      if (!cell) return 0;
      const letters = (this.querySelector('.katex-html')?.textContent ?? '').replace(
        /[^a-z]/g,
        ''
      ).length;
      return (cell === 'rel' ? 10 : letters * 10) * fitOf(this);
    });
    const { container } = render(view(LADDER));
    fireEvent.click(screen.getByRole('button', { name: 'Show all steps' }));
    return container;
  };

  const lines = (c: HTMLElement) => [...c.querySelectorAll<HTMLElement>('[data-line]')];
  const fit = (c: HTMLElement) => c.querySelector('ol')!.style.getPropertyValue('--ladder-fit');

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('keeps every step lined up when they fit', () => {
    const c = sized(1000);
    expect(fit(c)).toBe('');
    expect(lines(c).some((line) => 'stack' in line.dataset)).toBe(false);
  });

  it('shrinks the math a little before anything stacks', () => {
    const c = sized(620);
    const scale = Number(fit(c));
    expect(scale).toBeLessThan(1);
    expect(scale).toBeGreaterThanOrEqual(0.85);
    expect(lines(c).some((line) => 'stack' in line.dataset)).toBe(false);
  });

  it('stacks the widest step, and only as many as it takes, once shrinking is not enough', () => {
    const c = sized(560);
    expect(fit(c)).toBe('0.850');
    const stacked = lines(c).map((line) => 'stack' in line.dataset);
    expect(stacked).toEqual([false, true, false]);
  });
});
