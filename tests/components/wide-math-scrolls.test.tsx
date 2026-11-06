import React from 'react';
import { readFileSync } from 'node:fs';
import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { compileLesson } from '@/engine/lang';
import { lessonSchema } from '@/engine/ir/lesson';
import { MathNotationProvider } from '@/engine/artex/context';
import RichText, { proseClass } from '@/components/lesson/RichText';
import Callout from '@/components/lesson/Callout';
import Law from '@/components/lesson/Law';
import QuizExercise from '@/components/lesson/exercises/QuizExercise';

const WIDE = String.raw`\sqrt{(-2 - 1)^2 + (-3 - 1)^2 + (-7 - (-7))^2} + \sqrt{(-2 - 1)^2 + (-3 - 1)^2}`;

const slideOf = (body: string) =>
  lessonSchema.parse(compileLesson(`lesson "L" {\n  slide "s" { id: "s"\n${body}\n  }\n}`))
    .slides[0];

describe('display math', () => {
  it('sits in a box that scrolls, latin and arabic', () => {
    for (const notation of ['latin', 'ar'] as const) {
      const { container } = render(
        <MathNotationProvider notation={notation}>
          <RichText blocks>{`Lead.\n\n$$${WIDE}$$`}</RichText>
        </MathNotationProvider>
      );
      const box = container.querySelector('.math-display')!;
      expect(box).toBeTruthy();
      expect(
        box.querySelector(notation === 'ar' ? 'math[display="block"]' : '.katex')
      ).toBeTruthy();
    }
  });

  it('is capped to the column and keeps its scrollbar quiet', () => {
    const css = readFileSync('src/app/globals.css', 'utf8');
    const rule = css.match(/\.math-display \{[^}]*\}/)![0];
    expect(rule).toContain('max-width: 100%');
    expect(rule).toContain('overflow-x: auto');
    expect(rule).toContain('min-width: 0');
    expect(rule).toContain('scrollbar-width: thin');
    expect(rule).toContain('scrollbar-color: var(--color-neutral-300)');
    const utility = css.match(/@utility scroll-quiet \{[^}]*\}/)![0];
    expect(utility).toContain('scrollbar-color: var(--color-neutral-300) transparent');
    expect(utility).not.toMatch(/shadow|gradient|#[0-9a-f]{3,6}/i);
  });
});

describe('prose and callouts', () => {
  it('scroll their own text instead of widening a grid track', () => {
    expect(proseClass).toContain('scroll-quiet');
    const callout = render(<Callout block={{ tone: 'note', text: `see $${WIDE}$` }} />).container;
    expect(callout.querySelector('aside')!.className).toContain('grid-cols-[auto_minmax(0,1fr)]');
    expect(callout.querySelector('aside .rich-text.read')).toHaveClass('scroll-quiet');
    const law = render(<Law law={{ name: 'Wide', tex: WIDE }} />).container;
    expect(law.querySelector('figure')!.className).toContain('grid-cols-[auto_minmax(0,1fr)]');
    expect(law.querySelector('figure > .rich-text')).toHaveClass('scroll-quiet');
  });
});

describe('a body table', () => {
  it('scrolls inside its own box and never grows past the column', () => {
    const { container } = render(
      <RichText blocks>{`| a | b |\n|---|---|\n| $${WIDE}$ | $x$ |`}</RichText>
    );
    const box = container.querySelector('table')!.parentElement!;
    expect(box).toHaveClass('scroll-quiet', 'w-fit');
  });
});

describe('quiz answer buttons with a long equation', () => {
  const slide = slideOf(`    quiz {
      ask "Pick one"
      * "$${WIDE}$"
      - "$x$"
    }`);

  it('keeps the options in a single shrinkable column', () => {
    render(<QuizExercise slide={slide} value={null} checked={false} onChange={() => {}} />);
    const group = screen.getByRole('radiogroup');
    expect(group).toHaveClass('grid-cols-1');
    for (const wrap of group.children) expect(wrap).toHaveClass('min-w-0');
  });

  it('scrolls the equation inside the button, so the button keeps its width', () => {
    render(<QuizExercise slide={slide} value={null} checked={false} onChange={() => {}} />);
    for (const radio of screen.getAllByRole('radio')) {
      const text = radio.querySelector('.rich-text')!;
      expect(text).toHaveClass('scroll-quiet', 'flex-1');
      expect(radio).toHaveClass('w-full');
    }
  });
});
