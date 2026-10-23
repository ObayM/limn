import { describe, it, expect } from 'vitest';
import { render } from '@testing-library/react';
import { compileLesson } from '@/engine/lang';
import { lessonSchema } from '@/engine/ir/lesson';
import TableExercise from '@/components/lesson/exercises/TableExercise';
import { MathNotationProvider, type MathNotation } from '@/engine/artex/context';

const slide = lessonSchema.parse(
  compileLesson(`lesson "L" {
  slide "t" {
    id: "t"
    table {
      ask "fill it"
      header: ["$x$", "$y$"]
      row: 16, blank(-2.5)
    }
  }
}`)
).slides[0];

const givenCell = (notation: MathNotation) =>
  render(
    <MathNotationProvider notation={notation}>
      <TableExercise slide={slide} value={['']} checked={false} onChange={() => {}} />
    </MathNotationProvider>
  ).container.querySelector('tbody td')!.textContent;

describe('a table exercise', () => {
  it('shows a given cell in the book digits on an arabic page', () => {
    expect(givenCell('ar')).toContain('١٦');
    expect(givenCell('ar')).not.toMatch(/[0-9]/);
  });

  it('leaves a given cell alone on a latin page', () => {
    expect(givenCell('latin')).toBe('16');
  });
});
