import React, { useState } from 'react';
import { describe, it, expect } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { renderToString } from 'react-dom/server';
import { compileLesson } from '@/engine/lang';
import { lessonSchema } from '@/engine/ir/lesson';
import NameExercise from '@/components/lesson/exercises/NameExercise';
import { exercises } from '@/components/lesson/exercises';

const slideOf = (ask: string) =>
  lessonSchema.parse(
    compileLesson(`lesson "L" {
  slide "s" {
    id: "s"
    name {
      ask "${ask}"
      molecule: "CC(C)CC"
      wrong "3-methylbutane" "Number from the other end."
    }
  }
}`)
  ).slides[0];

function Harness({ slide }: { slide: ReturnType<typeof slideOf> }) {
  const [value, setValue] = useState('');
  const [checked, setChecked] = useState(false);
  const reg = exercises.name as any;
  return (
    <div>
      <NameExercise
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

describe('name exercise render', () => {
  it('draws the structure and a field on the server', () => {
    const html = renderToString(
      <NameExercise
        slide={slideOf('Name it.')}
        value=""
        checked={false}
        correct={null}
        onChange={() => {}}
      />
    );
    expect(html).toContain('data-molecule="CC(C)CC"');
    expect(html).toContain('<input');
  });

  it('types a right name', () => {
    render(<Harness slide={slideOf('Name it.')} />);
    fireEvent.change(screen.getByRole('textbox'), { target: { value: '2 Methyl-butane' } });
    fireEvent.click(screen.getByText('Check'));
    expect(screen.queryByText(/The answer is/i)).toBeNull();
  });

  it('shows the wrong note and the answer for a classic mistake', () => {
    render(<Harness slide={slideOf('Name it.')} />);
    fireEvent.change(screen.getByRole('textbox'), { target: { value: '3-methylbutane' } });
    fireEvent.click(screen.getByText('Check'));
    expect(screen.getByText('Number from the other end.')).toBeTruthy();
    expect(screen.getByText('2-methylbutane')).toBeTruthy();
  });

  it('types right to left for an Arabic ask, with the drawing left to right', () => {
    const { container } = render(<Harness slide={slideOf('سمّ هذا المركب')} />);
    expect(screen.getByRole('textbox').getAttribute('dir')).toBe('rtl');
    expect(container.querySelector('svg')!.parentElement!.getAttribute('dir')).toBe('ltr');
  });
});
