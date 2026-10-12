import React from 'react';
import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { compileLesson } from '@/engine/lang';
import { lessonSchema, type SlideIR } from '@/engine/ir/lesson';
import SlideView from '@/components/lesson/SlideView';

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

const before = (a: Element, b: Element) =>
  Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);

describe('a law on a slide', () => {
  const slide = slideOf(`    > Lead in.
    law "Electric current" {
      tex: "I = \\dfrac{Q}{t}"
      units: "amps, coulombs and seconds"
      > Charge per second.
    }
    > After it.
    scene plane {
      x: [0, 1]
      y: [0, 1]
    }`);

  it('shows the name, the formula set as display math, the units and the text', () => {
    const { container } = render(view(slide));
    const figure = container.querySelector('figure')!;
    expect(figure.querySelector('figcaption')!.textContent).toBe('Electric current');
    expect(figure.querySelector('.math-display .katex')).toBeTruthy();
    expect(figure.textContent).toContain('amps, coulombs and seconds');
    expect(figure.textContent).toContain('Charge per second.');
  });

  it('sits between the paragraphs it was written between, and draws the scene once', () => {
    const { container } = render(view(slide));
    const figure = container.querySelector('figure')!;
    expect(before(screen.getByText('Lead in.'), figure)).toBe(true);
    expect(before(figure, screen.getByText('After it.'))).toBe(true);
    expect(container.querySelectorAll('[dir="ltr"] svg')).toHaveLength(1);
  });

  it('leaves out the lines it was not given', () => {
    const { container } = render(view(slideOf('    law "Charge" {\n      tex: "Q = N e"\n    }')));
    const figure = container.querySelector('figure')!;
    expect(figure.querySelector('figcaption')!.textContent).toBe('Charge');
    expect(figure.children).toHaveLength(3);
  });
});
