import { describe, it, expect } from 'vitest';
import { render } from '@testing-library/react';
import { compileLesson } from '@/engine/lang';
import { lessonSchema } from '@/engine/ir/lesson';
import TableExercise from '@/components/lesson/exercises/TableExercise';
import { MathNotationProvider, type MathNotation } from '@/engine/artex/context';
import { LocaleProvider } from '@/components/i18n/LocaleProvider';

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

describe('a table with labelled rows', () => {
  it('puts each label at the head of its row, with an empty corner over them', () => {
    const labelled = lessonSchema.parse(
      compileLesson(`lesson "L" {
  slide "t" {
    id: "t"
    table {
      ask "fill it"
      header: ["$x$", "$y$"]
      rows: ["A", "B"]
      row: 1, blank(2)
      row: 3, blank(4)
    }
  }
}`)
    ).slides[0];
    const { container } = render(
      <TableExercise slide={labelled} value={['', '']} checked={false} onChange={() => {}} />
    );
    const heads = [...container.querySelectorAll('tbody th[scope="row"]')].map(
      (th) => th.textContent
    );
    expect(heads).toEqual(['A', 'B']);
    expect(container.querySelectorAll('thead th')).toHaveLength(3);
  });
});

describe('the score under a checked table', () => {
  const score = (lang: string) =>
    render(
      <LocaleProvider lang={lang}>
        <TableExercise slide={slide} value={['-2.5']} checked onChange={() => {}} />
      </LocaleProvider>
    ).container.textContent;

  it('is in the page language', () => {
    expect(score('en')).toContain('1 / 1 correct');
    expect(score('ar')).toContain('صحيح: 1 من 1');
    expect(score('ar')).not.toContain('correct');
  });
});
