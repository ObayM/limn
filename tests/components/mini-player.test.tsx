import React from 'react';
import { describe, it, expect } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { compileLesson } from '@/engine/lang';
import { lessonSchema } from '@/engine/ir/lesson';
import MiniPlayer from '@/components/limn/MiniPlayer';
import { LocaleProvider } from '@/components/i18n/LocaleProvider';

const lesson = lessonSchema.parse(
  compileLesson(`lesson "L" {
  slide "pair" {
    id: "pair"
    match {
      ask "pair them"
      pair "$1$" -> "one"
      pair "$2$" -> "two"
    }
  }
  slide "solve" {
    id: "solve"
    moves {
      ask "Solve"
      from "2x + 3 = 11"
      move "2x = 8" {
        * "Subtract 3"
        - "Divide by 2"
      }
    }
  }
}`)
);

const sameState = (id: string) => `  slide "${id}" {
    id: "${id}"
    scene plane {
      x: [-5, 5]
      y: [-5, 5]
      param k = 0 { range: [0, 5], step: 1 }
      button "bump" { step: { k: 1 } }
      label at (0, 0) = "k is \${k}"
    }
  }`;

const twins = lessonSchema.parse(
  compileLesson(`lesson "L" {\n${sameState('first')}\n${sameState('second')}\n}`)
);

describe('MiniPlayer', () => {
  it('never hands one slide the answer state of the slide before it', () => {
    const { container } = render(<MiniPlayer lesson={lesson} />);
    fireEvent.click(container.querySelectorAll('.mini-player-tab')[1]);
    expect(screen.getByRole('button', { name: 'Subtract 3' })).toBeTruthy();
  });

  it('starts the next slide from its own state when it declares the same names', () => {
    const { container } = render(<MiniPlayer lesson={twins} />);
    fireEvent.click(screen.getByRole('button', { name: 'bump' }));
    fireEvent.click(screen.getByRole('button', { name: 'bump' }));
    expect(container.textContent).toContain('k is 2');
    fireEvent.click(container.querySelectorAll('.mini-player-tab')[1]);
    expect(container.textContent).toContain('k is 0');
  });

  it("speaks the lesson's language on its buttons", () => {
    const { container } = render(
      <LocaleProvider lang="ar">
        <MiniPlayer lesson={lesson} />
      </LocaleProvider>
    );
    expect(container.querySelector('.mini-player-check')?.textContent).toBe('تحقق');
  });
});
