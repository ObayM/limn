import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, within } from '@testing-library/react';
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

const WORDS = lessonSchema.parse(
  compileLesson(`lesson "L" {
  slide "t" {
    id: "t"
    table {
      ask "Conjugate."
      header: ["", "present", "past"]
      bank: ["hablo", "hablé", "hablé", "habla"]
      row: "yo", blank("hablo"), blank("hablé")
      row: "él", blank("habla") { wrong "hablo" "Hablo is yo." }, blank("hablé")
      miss "habla" "Habla is él."
    }
  }
}`)
).slides[0];

function WordHarness({ start = ['', '', '', ''], checked = false, spy }: any) {
  const [value, setValue] = React.useState(start);
  return (
    <TableExercise
      slide={WORDS}
      value={value}
      checked={checked}
      onChange={(v: string[]) => {
        spy?.(v);
        setValue(v);
      }}
    />
  );
}

describe('a table of words', () => {
  const cell = (n: number) => screen.getByRole('button', { name: new RegExp(`^Cell ${n}`) });
  const tray = () => screen.getByRole('group', { name: 'Words to fill in' });

  it('lays the labels down the side and the bank under the grid, a doubled word once with its count', () => {
    const { container } = render(<WordHarness />);
    expect([...container.querySelectorAll('tbody th')].map((th) => th.textContent)).toEqual([
      'yo',
      'él',
    ]);
    expect(
      within(tray())
        .getAllByRole('button')
        .map((b) => b.textContent)
        .sort()
    ).toEqual(['habla', 'hablo', 'hablé×2']);
    expect(screen.queryByLabelText('More keys')).toBeNull();
  });

  it('puts a tapped word in the next tapped cell and takes it out of the bank', () => {
    const spy = vi.fn();
    render(<WordHarness spy={spy} />);
    fireEvent.click(within(tray()).getByText('hablo'));
    fireEvent.click(cell(1));
    expect(spy).toHaveBeenLastCalledWith(['hablo', '', '', '']);
    expect(within(tray()).queryByText('hablo')).toBeNull();
    fireEvent.click(within(tray()).getByText('hablé'));
    fireEvent.click(cell(2));
    expect(within(tray()).getByText('hablé').closest('button')!.textContent).toBe('hablé');
  });

  it('takes a placed word back into the hand when its cell is tapped', () => {
    const spy = vi.fn();
    render(<WordHarness start={['hablo', '', '', '']} spy={spy} />);
    fireEvent.click(cell(1));
    expect(spy).toHaveBeenLastCalledWith(['', '', '', '']);
    expect(screen.getByText(/Now tap the cell for hablo/)).toBeTruthy();
    fireEvent.click(cell(3));
    expect(spy).toHaveBeenLastCalledWith(['', '', 'hablo', '']);
  });

  it('marks each cell after a check and shows the why of a wrong word', () => {
    render(<WordHarness start={['habla', 'hablé', 'hablo', 'hablé']} checked />);
    expect(cell(1).className).toMatch(/danger/);
    expect(cell(2).className).toMatch(/success/);
    expect(cell(3).className).toMatch(/danger/);
    expect(cell(3).querySelector('s')!.textContent).toBe('hablo');
    expect(cell(3).textContent).toContain('habla');
    expect(screen.getByText('Hablo is yo.')).toBeTruthy();
    expect(screen.getByText('Habla is él.')).toBeTruthy();
    expect(screen.getByText('2 / 4 correct')).toBeTruthy();
    expect(screen.queryByRole('group', { name: 'Words to fill in' })).toBeNull();
  });
});
