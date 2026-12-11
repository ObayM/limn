import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { compileLesson } from '@/engine/lang';
import { lessonSchema } from '@/engine/ir/lesson';
import { LocaleProvider } from '@/components/i18n/LocaleProvider';
import MarkExercise from '@/components/lesson/exercises/MarkExercise';

const slideOf = (body: string) =>
  lessonSchema.parse(compileLesson(`lesson "L" {\n  slide "s" {\n    id: "s"\n${body}\n  }\n}`))
    .slides[0];

const CASE = slideOf(`    mark {
      ask "Tap the abnormal findings."
      > BP [[88/50]], pulse [[124]], temperature 37.2 °C, she is [[cold and dizzy]].
      miss "37.2" "37.2 °C is normal after birth."
      ! "Blood loss."
    }`);

const ARABIC = slideOf(`    mark {
      ask "اضغط على الأفعال."
      > [[ذهبَ]] الطالبُ إلى المدرسةِ، ثم [[عادَ]] إلى البيتِ.
    }`);

const CODE = slideOf(`    mark {
      ask "Tap the wrong line."
      by: line
      > s = 0
      > for x in xs:
      >     [[s = x]]
    }`);

function setup(slide: any, value: number[] | null, checked = false, lang: 'en' | 'ar' = 'en') {
  const onChange = vi.fn();
  render(
    <LocaleProvider lang={lang}>
      <MarkExercise slide={slide} value={value} checked={checked} onChange={onChange} />
    </LocaleProvider>
  );
  return onChange;
}

const tap = (name: string) => fireEvent.click(screen.getByRole('button', { name }));

describe('MarkExercise taps', () => {
  it('marks a word on tap and unmarks it on a second tap', () => {
    const onChange = setup(CASE, [3]);
    tap('88/50');
    expect(onChange).toHaveBeenLastCalledWith([1, 3]);
    tap('124');
    expect(onChange).toHaveBeenLastCalledWith([]);
  });

  it('selects a whole marked group from any tap inside it', () => {
    const onChange = setup(CASE, []);
    tap('cold and dizzy');
    expect(onChange).toHaveBeenLastCalledWith([9]);
  });

  it('never makes punctuation tappable', () => {
    setup(CASE, []);
    const names = screen.getAllByRole('button').map((b) => b.textContent);
    expect(names).toContain('°C');
    expect(names.some((n) => /^[,.]|[,.]$/.test(n ?? ''))).toBe(false);
  });

  it('toggles from the keyboard', () => {
    const onChange = setup(CASE, []);
    fireEvent.keyDown(screen.getByRole('button', { name: 'pulse' }), {
      key: 'Enter',
    });
    expect(onChange).toHaveBeenLastCalledWith([2]);
  });

  it('shows which taps are pressed', () => {
    setup(CASE, [1]);
    expect(screen.getByRole('button', { name: '88/50' }).getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByRole('button', { name: '124' }).getAttribute('aria-pressed')).toBe('false');
  });

  it('taps the right word in an arabic passage, laid out right to left', () => {
    const onChange = setup(ARABIC, [], false, 'ar');
    tap('عادَ');
    expect(onChange).toHaveBeenLastCalledWith([5]);
    expect(screen.getByRole('button', { name: 'عادَ' }).closest('p')!.getAttribute('dir')).toBe(
      'auto'
    );
    expect(screen.getByText(/اضغط على كلمة/)).toBeTruthy();
  });

  it('taps a whole line with by: line', () => {
    const onChange = setup(CODE, []);
    tap('s = x');
    expect(onChange).toHaveBeenLastCalledWith([2]);
    expect(screen.getByText(/Tap a line/)).toBeTruthy();
  });
});

describe('MarkExercise after a check', () => {
  it('ignores taps', () => {
    const onChange = setup(CASE, [1, 5], true);
    tap('pulse');
    expect(onChange).not.toHaveBeenCalled();
  });

  it('shows the partial score, the wrong taps and the why of a tapped miss', () => {
    setup(CASE, [1, 5], true);
    expect(screen.getByText(/1 \/ 3 found/)).toBeTruthy();
    expect(screen.getByText(/Wrong taps: 1/)).toBeTruthy();
    expect(screen.getByText('37.2 °C is normal after birth.')).toBeTruthy();
  });

  it('keeps quiet about a miss that was not tapped', () => {
    setup(CASE, [1, 3, 9], true);
    expect(screen.getByText(/3 \/ 3 found/)).toBeTruthy();
    expect(screen.queryByText(/Wrong taps/)).toBeNull();
    expect(screen.queryByText('37.2 °C is normal after birth.')).toBeNull();
  });
});
