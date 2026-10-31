import React, { useState } from 'react';
import { describe, it, expect } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { renderToString } from 'react-dom/server';
import { compileLesson } from '@/engine/lang';
import { lessonSchema } from '@/engine/ir/lesson';
import ConfigurationExercise from '@/components/lesson/exercises/ConfigurationExercise';
import { exercises } from '@/components/lesson/exercises';

const slideOf = (species = 'Fe3+') =>
  lessonSchema.parse(
    compileLesson(`lesson "L" {
  slide "s" {
    id: "s"
    configuration {
      ask "Fill the boxes."
      species: "${species}"
      wrong "4s:2 3d:11100" "The 4s electrons leave first."
    }
  }
}`)
  ).slides[0];

function Harness({ slide }: { slide: ReturnType<typeof slideOf> }) {
  const reg = exercises.configuration as any;
  const [value, setValue] = useState<string[]>(reg.initial(slide));
  const [checked, setChecked] = useState(false);
  return (
    <div>
      <ConfigurationExercise
        slide={slide}
        value={value}
        checked={checked}
        correct={checked ? reg.check(slide, value) : null}
        onChange={setValue}
      />
      <button onClick={() => setChecked(true)}>Check</button>
    </div>
  );
}

const box = (name: string) => document.querySelector(`[data-cell="${name}"]`) as HTMLElement;
const tap = (name: string, times = 1) => {
  for (let i = 0; i < times; i++) fireEvent.click(box(name));
};
const arrows = (name: string) => box(name).querySelectorAll('line').length;

describe('configuration exercise', () => {
  it('draws the core, the subshell names and every box on the server', () => {
    const html = renderToString(
      <ConfigurationExercise
        slide={slideOf()}
        value={['0', '00000']}
        checked={false}
        correct={null}
        onChange={() => {}}
      />
    );
    expect(html).toContain('data-core="Ar"');
    expect(html).toContain('data-cell="4s-1"');
    expect(html).toContain('data-cell="3d-5"');
  });

  it('cycles a box empty, one up, a pair, empty on each tap', () => {
    render(<Harness slide={slideOf()} />);
    expect(arrows('3d-1')).toBe(0);
    tap('3d-1');
    expect(arrows('3d-1')).toBe(1);
    expect(box('3d-1').getAttribute('aria-label')).toMatch(/one arrow up/);
    tap('3d-1');
    expect(arrows('3d-1')).toBe(2);
    expect(box('3d-1').getAttribute('aria-label')).toMatch(/a pair/);
    tap('3d-1');
    expect(arrows('3d-1')).toBe(0);
    expect(arrows('3d-2')).toBe(0);
  });

  it('makes every box a 44px button, a comfortable tap on a phone', () => {
    render(<Harness slide={slideOf()} />);
    const boxes = document.querySelectorAll('button[data-cell]');
    expect(boxes).toHaveLength(6);
    for (const b of boxes) expect(b.className).toMatch(/\bh-11\b.*\bw-11\b|\bw-11\b.*\bh-11\b/);
  });

  it('is right when the boxes match the book', () => {
    render(<Harness slide={slideOf()} />);
    for (let i = 1; i <= 5; i++) tap(`3d-${i}`);
    fireEvent.click(screen.getByText('Check'));
    expect(screen.queryByText(/The answer is/i)).toBeNull();
    expect(document.querySelector('button[data-cell]')).toBeNull();
  });

  it('shows the wrong note and the right boxes for a classic mistake', () => {
    render(<Harness slide={slideOf()} />);
    tap('4s-1', 2);
    for (let i = 1; i <= 3; i++) tap(`3d-${i}`);
    fireEvent.click(screen.getByText('Check'));
    expect(screen.getByText('The 4s electrons leave first.')).toBeTruthy();
    const shown = [...document.querySelectorAll('[role="img"][data-cell^="3d"]')].slice(-5);
    expect(shown.map((c) => c.querySelectorAll('line').length)).toEqual([1, 1, 1, 1, 1]);
  });

  it('keeps the drawing left to right in an Arabic page', () => {
    render(
      <div dir="rtl">
        <Harness slide={slideOf()} />
      </div>
    );
    expect(box('4s-1').closest('[dir="ltr"]')).not.toBeNull();
  });
});
