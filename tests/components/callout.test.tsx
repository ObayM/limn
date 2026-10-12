import React from 'react';
import { describe, it, expect } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { compileLesson } from '@/engine/lang';
import { lessonSchema, type SlideIR } from '@/engine/ir/lesson';
import SlideView from '@/components/lesson/SlideView';
import { LocaleProvider } from '@/components/i18n/LocaleProvider';

const slideOf = (body: string) =>
  lessonSchema.parse(compileLesson(`lesson "L" {\n  slide "s" {\n    id: "s"\n${body}\n  }\n}`))
    .slides[0];

const SCENE = `    scene plane {
      x: [0, 1]
      y: [0, 1]
      param h = 1 { range: [0, 1], step: 0.1 }
      slider h
    }`;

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

describe('slide body', () => {
  const slide = slideOf(`    > Lead in.
    definition "Electric current" {
      source: "Textbook, p. 14"
      > Charge per second.
    }
${SCENE}
    > After the picture.`);

  it('renders prose, callouts and the scene in the order they were written', () => {
    const { container } = render(view(slide));
    const lead = screen.getByText('Lead in.');
    const title = screen.getByText('Electric current');
    const scene = container.querySelector('svg.scene-svg, [dir="ltr"] svg')!;
    const after = screen.getByText('After the picture.');
    expect(scene).toBeTruthy();
    expect(before(lead, title)).toBe(true);
    expect(before(title, scene)).toBe(true);
    expect(before(scene, after)).toBe(true);
  });

  it('shows where a definition comes from', () => {
    render(view(slide));
    expect(screen.getByText('Charge per second.')).toBeTruthy();
    expect(screen.getByText('Textbook, p. 14')).toBeTruthy();
  });

  it('keeps the same scene mounted when the text above it arrives late', () => {
    const { container, rerender } = render(view({ ...slide, body: undefined }));
    const scene = container.querySelector('[dir="ltr"]');
    expect(scene).toBeTruthy();
    rerender(view(slide));
    expect(screen.getByText('Lead in.')).toBeTruthy();
    expect(container.querySelector('[dir="ltr"]')).toBe(scene);
  });

  it('still draws the scene when the player blanks the body', () => {
    const { container } = render(view({ ...slide, body: undefined, exercise: undefined }));
    expect(container.querySelector('[dir="ltr"] svg')).toBeTruthy();
    expect(screen.queryByText('Lead in.')).toBeNull();
  });
});

describe('callout titles', () => {
  const untitled = slideOf('    trap {\n      > Current is not used up.\n    }');

  it('falls back to the name of the tone', () => {
    render(view(untitled));
    expect(screen.getByText('Watch out')).toBeTruthy();
  });

  it('says it in arabic on the arabic side', () => {
    render(<LocaleProvider lang="ar">{view(untitled)}</LocaleProvider>);
    expect(screen.getByText('خد بالك')).toBeTruthy();
  });
});

describe('more', () => {
  const slide = slideOf('    more "Still stuck?" {\n      > Think of water in a pipe.\n    }');

  it('stays folded until it is tapped, then folds back', () => {
    render(view(slide));
    const toggle = screen.getByRole('button', { name: 'Still stuck?' });
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByText('Think of water in a pipe.')).toBeNull();

    fireEvent.click(toggle);
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    expect(screen.getByText('Think of water in a pipe.')).toBeTruthy();

    fireEvent.click(toggle);
    expect(screen.queryByText('Think of water in a pipe.')).toBeNull();
  });

  it('names the panel it opens and shows a source inside it', () => {
    render(
      view(slideOf('    more "Why?" {\n      source: "Textbook, p. 22"\n      > Because.\n    }'))
    );
    const toggle = screen.getByRole('button', { name: 'Why?' });
    expect(screen.queryByText('Textbook, p. 22')).toBeNull();
    fireEvent.click(toggle);
    const panel = document.getElementById(toggle.getAttribute('aria-controls')!)!;
    expect(panel.textContent).toContain('Because.');
    expect(panel.textContent).toContain('Textbook, p. 22');
  });

  it('asks "didn\'t get it?" when it has no title', () => {
    render(view(slideOf('    more {\n      > Another angle.\n    }')));
    expect(screen.getByRole('button', { name: "Didn't get it?" })).toBeTruthy();
  });
});
