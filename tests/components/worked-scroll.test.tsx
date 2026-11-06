import React from 'react';
import { describe, it, expect } from 'vitest';
import { render } from '@testing-library/react';
import { MathNotationProvider } from '@/engine/artex/context';
import Worked from '@/components/lesson/Worked';

const worked = {
  steps: [
    { tex: 'f(x) = 3x^2 + 2x + 1', why: 'a note under the formula' },
    { tex: '\\dfrac{a}{b}' },
  ],
};

describe('worked ladder at a narrow width', () => {
  it('lets each side of a relation scroll in its own box', () => {
    const { container } = render(<Worked worked={worked} />);
    const first = container.querySelector('ol > li');
    const cells = first!.querySelectorAll(':scope > div:first-child > div');
    expect(cells).toHaveLength(3);
    for (const cell of cells) expect(cell).toHaveClass('scroll-quiet');
  });

  it('lets a line with no relation scroll as one box', () => {
    const { container } = render(<Worked worked={{ steps: [worked.steps[1]] }} />);
    expect(container.querySelector('ol > li > div')).toHaveClass('scroll-quiet', 'col-span-3');
  });

  it('keeps the note on its own row under the formula, with room kept for it beside the formula', () => {
    const { container } = render(<Worked worked={worked} />);
    const note = container.querySelector('ol > li > div.read-sm');
    expect(note).toHaveClass('col-span-full', '@2xl:col-span-1');
    expect(container.querySelector('ol')!.className).toContain(
      '@2xl:grid-cols-[auto_auto_auto_minmax(12rem,1fr)]'
    );
  });

  it('keeps the same structure under the arabic notation', () => {
    const { container } = render(
      <MathNotationProvider notation="ar">
        <Worked worked={worked} />
      </MathNotationProvider>
    );
    expect(container.querySelector('ol')).toHaveAttribute('dir', 'rtl');
    expect(container.querySelectorAll('ol > li > div:first-child .scroll-quiet').length).toBe(3);
  });
});
