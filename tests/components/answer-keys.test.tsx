import { useState } from 'react';
import { describe, it, expect } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import { compileLesson } from '@/engine/lang';
import { lessonSchema } from '@/engine/ir/lesson';
import NumericExercise from '@/components/lesson/exercises/NumericExercise';
import TableExercise from '@/components/lesson/exercises/TableExercise';
import { parseNumber } from '@/engine/checks/number';

const slideOf = (body: string) =>
  lessonSchema.parse(compileLesson(`lesson "L" {\n  slide "s" {\n    id: "s"\n${body}\n  }\n}`))
    .slides[0];

const numeric = slideOf(`    numeric {
      ask "n"
      answer: -2.5e20
      tolerance: 1%
    }`);

const table = slideOf(`    table {
      ask "t"
      header: ["x", "y"]
      row: 1, blank(-1)
      row: 2, blank(-2)
    }`);

function Numeric({ start = '', checked = false }) {
  const [value, setValue] = useState(start);
  return (
    <NumericExercise
      slide={numeric}
      value={value}
      checked={checked}
      correct={false}
      onChange={setValue}
    />
  );
}

function Table() {
  const [value, setValue] = useState(['', '']);
  return <TableExercise slide={table} value={value} checked={false} onChange={setValue} />;
}

const box = () => screen.getByRole('textbox', { name: 'your answer' }) as HTMLInputElement;
const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
const caret = (el: HTMLInputElement, at: number) => {
  el.focus();
  el.setSelectionRange(at, at);
};
const nextFrame = () => act(() => new Promise<void>((r) => requestAnimationFrame(() => r())));

describe('the keys under a numeric answer', () => {
  it('types a minus, a fraction bar and a power of ten at the caret', async () => {
    render(<Numeric start="2.5" />);
    caret(box(), 0);
    press('minus');
    expect(box().value).toBe('-2.5');

    caret(box(), 4);
    press('times ten to the power');
    fireEvent.change(box(), { target: { value: `${box().value}20` } });
    expect(box().value).toBe('-2.5×10^20');
    expect(parseNumber(box().value)).toBe(-2.5e20);

    caret(box(), 0);
    press('over, for a fraction');
    expect(box().value).toBe('/-2.5×10^20');
  });

  it('puts the caret after what it typed and keeps the box focused', async () => {
    render(<Numeric start="25" />);
    caret(box(), 1);
    press('times ten to the power');
    await nextFrame();
    expect(box().value).toBe('2×10^5');
    expect(document.activeElement).toBe(box());
    expect(box().selectionStart).toBe(5);
  });

  it('replaces a selection', () => {
    render(<Numeric start="123" />);
    box().focus();
    box().setSelectionRange(1, 3);
    press('over, for a fraction');
    expect(box().value).toBe('1/');
  });

  it('goes away once the answer is checked', () => {
    render(<Numeric start="3" checked />);
    expect(screen.queryByRole('button', { name: 'minus' })).toBeNull();
  });
});

describe('the keys under a table', () => {
  it('type into the blank the student was last in', () => {
    render(<Table />);
    const [first, second] = screen.getAllByRole('textbox') as HTMLInputElement[];
    fireEvent.change(first, { target: { value: '1' } });
    caret(second, 0);
    fireEvent.focus(second);
    press('minus');
    expect(second.value).toBe('-');
    expect(first.value).toBe('1');
  });
});
