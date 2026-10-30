import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, act, fireEvent } from '@testing-library/react';
import HintLadder from '@/components/lesson/HintLadder';
import SlideView from '@/components/lesson/SlideView';
import { compileLesson } from '@/engine/lang';
import { lessonSchema } from '@/engine/ir/lesson';

afterEach(() => vi.useRealTimers());

const hint = () => fireEvent.click(screen.getByRole('button', { name: /hint/i }));
const showMe = () => screen.queryByRole('button', { name: /show me/i });

describe('show me in the hint ladder', () => {
  it('waits for the last hint, then plays once', () => {
    const onShowMe = vi.fn();
    render(<HintLadder hints={['first', 'second']} onShowMe={onShowMe as never} />);
    expect(showMe()).toBeNull();
    hint();
    expect(showMe()).toBeNull();
    hint();
    fireEvent.click(showMe()!);
    expect(onShowMe).toHaveBeenCalledTimes(1);
    expect(showMe()).toBeNull();
  });

  it('is not offered without a showme, or once the answer is checked', () => {
    const { rerender } = render(<HintLadder hints={['first']} />);
    hint();
    expect(showMe()).toBeNull();
    rerender(<HintLadder hints={['first']} onShowMe={(() => {}) as never} disabled />);
    expect(showMe()).toBeNull();
  });
});

describe('show me on an exercise in a slide', () => {
  const slide = lessonSchema.parse(
    compileLesson(`lesson "L" {
  slide "s" {
    id: "s"
    scene plane {
      x: [0, 1]
      y: [0, 1]
      param h = 1 { range: [0, 1], step: 0.001 }
      slider h
    }
    quiz {
      ask "What happens as h shrinks?"
      * "the gap closes"
      - "the gap grows"
      hint "Drag the slider left"
      showme: { h: 0.001 }
      dur: 0
    }
  }
}`)
  ).slides[0];

  it('drives the scene once the hints run out, and says so', () => {
    vi.useFakeTimers();
    const scopes: Record<string, unknown>[] = [];
    const onShowMe = vi.fn();
    render(
      <SlideView
        slide={slide}
        value={null}
        checked={false}
        correct={null}
        onChange={() => {}}
        goalsMet={[]}
        onShowMe={onShowMe}
        onScopeChange={(s: Record<string, unknown>) => scopes.push(s)}
      />
    );
    expect(showMe()).toBeNull();
    hint();
    fireEvent.click(showMe()!);
    act(() => vi.advanceTimersByTime(100));
    expect(scopes.at(-1)?.h).toBe(0.001);
    expect(onShowMe).toHaveBeenCalledWith('exercise');
  });

  it('brings the scene into view first, since the hints can sit far below it', () => {
    const scrolled: Element[] = [];
    HTMLElement.prototype.scrollIntoView = function (this: HTMLElement) {
      scrolled.push(this);
    };
    render(
      <SlideView
        slide={slide}
        value={null}
        checked={false}
        correct={null}
        onChange={() => {}}
        goalsMet={[]}
        onScopeChange={() => {}}
      />
    );
    hint();
    fireEvent.click(showMe()!);
    expect(scrolled.map((el) => el.tagName)).toEqual(['FIGURE']);
    delete (HTMLElement.prototype as Partial<HTMLElement>).scrollIntoView;
  });
});
