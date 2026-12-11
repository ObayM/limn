import React, { useState } from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, within } from '@testing-library/react';
import { compileLesson } from '@/engine/lang';
import { lessonSchema } from '@/engine/ir/lesson';
import { LocaleProvider } from '@/components/i18n/LocaleProvider';
import SlideView from '@/components/lesson/SlideView';

const slideOf = (body: string) =>
  lessonSchema.parse(compileLesson(`lesson "L" {\n  slide "s" {\n    id: "s"\n${body}\n  }\n}`))
    .slides[0];

const FIGURE = slideOf(`    scene plane {
      x: [0, 10]
      y: [0, 8]
      axes: false
      rect fig = (0, 0) { w: 10, h: 8 }
    }
    place {
      ask "Name the parts."
      pin "Apex" -> (5, 7)
      pin "Base" -> (5, 1)
      decoy "Side"
      miss "Apex" -> "Base" "The apex is the top."
    }`);

const FLOW = slideOf(`    scene flow {
      box a = "Start"
      box b = ?
      box c = ?
      a -> b -> c
    }
    place {
      ask "Fill the boxes."
      pin "Middle" -> b
      pin "End" -> c
    }`);

function Harness({ slide, start, checked = false, lang = 'en', spy }: any) {
  const [value, setValue] = useState(start ?? slide.exercise.pins.map(() => null));
  return (
    <LocaleProvider lang={lang}>
      <SlideView
        slide={slide}
        value={value}
        checked={checked}
        correct={null}
        onChange={(v: unknown) => {
          spy?.(v);
          setValue(v);
        }}
        goalsMet={[]}
        onScopeChange={() => {}}
      />
    </LocaleProvider>
  );
}

const chip = (name: string) => screen.getByRole('button', { name, pressed: false });
const spot = (n: number) => screen.getByRole('button', { name: new RegExp(`^Spot ${n}`) });

afterEach(() => vi.restoreAllMocks());

describe('PlaceExercise taps', () => {
  it('shows every name and decoy as a chip and one spot per pin', () => {
    render(<Harness slide={FIGURE} />);
    const tray = screen.getByRole('group', { name: 'Names to place' });
    expect(
      within(tray)
        .getAllByRole('button')
        .map((b) => b.textContent)
        .sort()
    ).toEqual(['Apex', 'Base', 'Side']);
    expect(spot(1)).toBeTruthy();
    expect(spot(2)).toBeTruthy();
  });

  it('puts a tapped name on the next tapped spot', () => {
    const spy = vi.fn();
    render(<Harness slide={FIGURE} spy={spy} />);
    fireEvent.click(chip('Base'));
    expect(screen.getByRole('button', { name: 'Base', pressed: true })).toBeTruthy();
    expect(screen.getByText('Now tap the spot for Base.')).toBeTruthy();
    fireEvent.click(spot(2));
    expect(spy).toHaveBeenLastCalledWith([null, 'Base']);
    expect(screen.getByRole('button', { name: 'Spot 2: Base' })).toBeTruthy();
    expect(within(screen.getByRole('group', { name: 'Names to place' })).queryByText('Base')).toBeNull();
  });

  it('picks a placed name back up and moves it to another spot', () => {
    const spy = vi.fn();
    render(<Harness slide={FIGURE} start={['Base', null]} spy={spy} />);
    fireEvent.click(spot(1));
    expect(spy).toHaveBeenLastCalledWith([null, null]);
    expect(screen.getByRole('button', { name: 'Base', pressed: true })).toBeTruthy();
    fireEvent.click(spot(2));
    expect(spy).toHaveBeenLastCalledWith([null, 'Base']);
  });

  it('swaps out a name already on the spot', () => {
    const spy = vi.fn();
    render(<Harness slide={FIGURE} start={['Base', null]} spy={spy} />);
    fireEvent.click(chip('Side'));
    fireEvent.click(spot(1));
    expect(spy).toHaveBeenLastCalledWith(['Side', null]);
    expect(within(screen.getByRole('group', { name: 'Names to place' })).getByText('Base')).toBeTruthy();
  });

  it('taps a placed name on the scene to pick it up', () => {
    const spy = vi.fn();
    const { container } = render(<Harness slide={FIGURE} start={['Apex', 'Base']} spy={spy} />);
    fireEvent.click(container.querySelector('[data-placed="1"]')!);
    expect(spy).toHaveBeenLastCalledWith(['Apex', null]);
  });

  it('places with the keyboard', () => {
    const spy = vi.fn();
    render(<Harness slide={FIGURE} spy={spy} />);
    fireEvent.click(chip('Apex'));
    fireEvent.keyDown(spot(1), { key: 'Enter' });
    expect(spy).toHaveBeenLastCalledWith(['Apex', null]);
  });

  it('drops a dragged name on a spot', () => {
    const spy = vi.fn();
    render(<Harness slide={FIGURE} spy={spy} />);
    const target = spot(2);
    document.elementFromPoint = vi.fn(() => target);
    fireEvent.pointerDown(chip('Apex'), { clientX: 10, clientY: 10, button: 0 });
    fireEvent.pointerMove(window, { clientX: 60, clientY: 80 });
    fireEvent.pointerUp(window, { clientX: 60, clientY: 80 });
    expect(spy).toHaveBeenLastCalledWith([null, 'Apex']);
  });

  it('fills the empty boxes of a flow', () => {
    const spy = vi.fn();
    render(<Harness slide={FLOW} spy={spy} />);
    fireEvent.click(chip('End'));
    fireEvent.click(spot(2));
    fireEvent.click(chip('Middle'));
    fireEvent.click(spot(1));
    expect(spy).toHaveBeenLastCalledWith(['Middle', 'End']);
    expect(screen.getByText("All placed. Hit Check when you're ready.")).toBeTruthy();
  });

  it('after a check shows the score and the why of a miss, and taps do nothing', () => {
    const spy = vi.fn();
    const { container } = render(
      <Harness slide={FIGURE} start={['Base', 'Apex']} checked spy={spy} />
    );
    expect(screen.getByText('0 / 2 right')).toBeTruthy();
    expect(screen.getByText('The apex is the top.')).toBeTruthy();
    expect(screen.queryByRole('group', { name: 'Names to place' })).toBeNull();
    fireEvent.click(container.querySelector('[data-spot="0"]')!);
    expect(spy).not.toHaveBeenCalled();
    expect(container.querySelectorAll('[data-placed] s')).toHaveLength(2);
  });

  it('speaks arabic', () => {
    render(<Harness slide={FIGURE} lang="ar" />);
    expect(screen.getByRole('group', { name: 'الأسماء المطلوب وضعها' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'المكان 1' })).toBeTruthy();
  });
});
