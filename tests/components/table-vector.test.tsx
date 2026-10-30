import { useState } from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import { compileLesson } from '@/engine/lang';
import { lessonSchema } from '@/engine/ir/lesson';
import LessonPlayer from '@/components/lesson/LessonPlayer';
import TableExercise from '@/components/lesson/exercises/TableExercise';
import { LocaleProvider } from '@/components/i18n/LocaleProvider';
import { MathNotationProvider } from '@/engine/artex/context';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
  usePathname: () => '/courses/space/l',
}));

const tracker = vi.hoisted(() => ({
  track: vi.fn(),
  enterSlide: vi.fn(),
  leave: vi.fn(),
  control: vi.fn(),
}));

vi.mock('@/components/lesson/useLessonTracker', () => ({ default: () => tracker }));

const lesson = lessonSchema.parse(
  compileLesson(`lesson "L" {
  slide "Cross" {
    id: "cross"
    table {
      ask "Find the unit vector."
      vector: blank(2/3), blank(-1/3) { wrong 1/3 "Dividing by a positive keeps the sign." -> "d-sign" retry }, blank(-2/3)
      tolerance: 0.01
    }
  }
  slide "Sign" {
    id: "d-sign"
    hidden: true
    > The length is positive.
  }
}`)
);

const ijk = lessonSchema.parse(
  compileLesson(`lesson "L" {
  slide "s" {
    id: "s"
    table {
      ask "Finish it."
      vector ijk: -15, blank(-7), blank(-9)
    }
  }
}`)
).slides[0];

beforeEach(() => {
  tracker.track.mockClear();
  vi.stubGlobal('matchMedia', () => ({
    matches: false,
    addEventListener: () => {},
    removeEventListener: () => {},
  }));
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init?: RequestInit) =>
      url.startsWith('/api/progress') && init?.method !== 'POST'
        ? new Response(JSON.stringify({ currentStep: 0, completed: false, quizHistory: [] }))
        : new Response('{}')
    )
  );
});

const click = async (name: string) => {
  fireEvent.click(screen.getByRole('button', { name }));
  await act(async () => {});
};

const component = (n: number) => screen.getByRole('textbox', { name: `component ${n}` });
const checkButton = () => screen.getByRole('button', { name: 'Check' }) as HTMLButtonElement;

describe('a vector answer', () => {
  it('takes a number per component, checks only once all are in, shows the why and detours', async () => {
    render(
      <LessonPlayer
        slides={lesson.slides as never[]}
        lessonId="l"
        coursePath="space"
        nextLessonId={null}
      />
    );
    await act(async () => {});

    expect(component(1).getAttribute('inputmode')).toBe('decimal');
    fireEvent.change(component(1), { target: { value: '0.67' } });
    fireEvent.change(component(2), { target: { value: '0.33' } });
    expect(checkButton().disabled).toBe(true);
    fireEvent.change(component(3), { target: { value: '-0.67' } });
    expect(checkButton().disabled).toBe(false);
    await click('Check');

    expect(screen.getByText('Dividing by a positive keeps the sign.')).toBeTruthy();
    expect(tracker.track.mock.calls.filter(([type]) => type === 'check')).toEqual([
      ['check', 'cross', { correct: false, kind: 'table', wrong: '1:0' }],
    ]);
    await click("Let's back up");
    expect(screen.getByText('The length is positive.')).toBeTruthy();
  });

  it('keeps the why hidden for a component that is right', () => {
    render(
      <TableExercise
        slide={lesson.slides[0]}
        value={['0.67', '-0.33', '-0.67']}
        checked
        onChange={() => {}}
      />
    );
    expect(screen.queryByText('Dividing by a positive keeps the sign.')).toBeNull();
  });

  it('runs right to left in arabic notation, like every other vector on the page', () => {
    const { container } = render(
      <LocaleProvider lang="ar">
        <div dir="rtl">
          <TableExercise
            slide={lesson.slides[0]}
            value={['', '', '']}
            checked={false}
            onChange={() => {}}
          />
        </div>
      </LocaleProvider>
    );
    const row = container.querySelector('[data-vector]')!;
    expect(row.getAttribute('dir')).toBe('rtl');
    expect(row.querySelectorAll('input[dir="ltr"]')).toHaveLength(3);
    expect(row.textContent).toBe('(،،)');
    expect(screen.getByRole('textbox', { name: 'المركبة 2' })).toBeTruthy();
    expect(container.querySelector('table')).toBeNull();
  });

  it('stays left to right on an arabic page with latin notation', () => {
    const { container } = render(
      <LocaleProvider lang="ar">
        <MathNotationProvider notation="latin">
          <div dir="rtl">
            <TableExercise
              slide={lesson.slides[0]}
              value={['', '', '']}
              checked={false}
              onChange={() => {}}
            />
          </div>
        </MathNotationProvider>
      </LocaleProvider>
    );
    const row = container.querySelector('[data-vector]')!;
    expect(row.getAttribute('dir')).toBe('ltr');
    expect(row.textContent).toBe('(,,)');
  });

  it('writes each component against its unit vector in ijk form, given ones included', () => {
    function Ijk() {
      const [value, setValue] = useState(['', '']);
      return <TableExercise slide={ijk} value={value} checked={false} onChange={setValue} />;
    }
    const { container } = render(<Ijk />);
    const row = container.querySelector('[data-vector]')!;
    expect(row.querySelectorAll('input')).toHaveLength(2);
    expect(row.textContent).toContain('-15');
    expect(row.querySelectorAll('.katex')).toHaveLength(3);
    fireEvent.change(component(2), { target: { value: '-7' } });
    expect((component(2) as HTMLInputElement).value).toBe('-7');
  });
});
