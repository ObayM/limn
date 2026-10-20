import React from 'react';
import { afterEach, describe, it, expect, vi } from 'vitest';
import { act, render, screen } from '@testing-library/react';
import { renderToStaticMarkup } from 'react-dom/server';
import { compileLesson } from '@/engine/lang';
import { lessonSchema, type SlideIR } from '@/engine/ir/lesson';
import { beatsOf } from '@/engine/runtime/beats';
import SlideView from '@/components/lesson/SlideView';

const slideOf = (body: string) =>
  lessonSchema.parse(compileLesson(`lesson "L" {\n  slide "s" { id: "s"\n${body}\n  }\n}`))
    .slides[0];

const SLIDE = slideOf(`    > One.
    >
    > Two.
    note {
      > Mind it.
    }
    law "Charge" {
      tex: "Q = N e"
    }
    worked "Solve it" {
      step "2x = 8" { why: "Take 3 from both sides" }
      step "x = 4" {
        why: "Halve both sides"
        detail {
          step "8 / 2 = 4" { why: "Half of eight" }
        }
      }
      > Check it.
    }
    scene plane {
      x: [0, 1]
      y: [0, 1]
      param h = 1 { range: [0, 1], step: 0.1 }
      slider h { label: "h" }
      step "start here" { set: { h: 1 }, hint: "look left" }
      step "shrink it" { animate: { h: 0.6 }, dur: 1000 }
      step "shrink it more" { animate: { h: 0.2 }, dur: 1000 }
    }
    goal "Shrink h" { when: h < 0.5 }
    quiz {
      ask "Why can we divide?"
      * "h isn't 0"
      - "h is 0"
      after: goals
    }`);

const view = (slide: SlideIR, beat?: number, goalsMet: boolean[] = [false]) => (
  <SlideView
    slide={slide}
    value={null}
    checked={false}
    correct={null}
    onChange={() => {}}
    goalsMet={goalsMet}
    onScopeChange={() => {}}
    beat={beat}
  />
);

const hidden = (text: string) => screen.getByText(text).closest('.invisible') !== null;
const readout = () => screen.getByLabelText('h').getAttribute('value');

const BEATS = {
  one: 1,
  two: 2,
  callout: 3,
  law: 4,
  step1: 5,
  step2: 6,
  detail: 7,
  closing: 8,
  scene: 9,
  tl1: 10,
  tl2: 11,
  goals: 12,
  exercise: 13,
};

afterEach(() => {
  vi.useRealTimers();
});

describe('a slide with no beat cursor', () => {
  it('hides nothing and animates nothing, as the student player always did', () => {
    const html = renderToStaticMarkup(view(SLIDE));
    expect(html).not.toContain('invisible');
    expect(html).not.toContain('animate-reveal');
    expect(html).toContain('Next step');
    expect(html).toContain('Play');
    expect(html).not.toContain('Why can we divide?');
  });

  it('renders the same with the prop left off', () => {
    const bare = (
      <SlideView
        slide={SLIDE}
        value={null}
        checked={false}
        correct={null}
        onChange={() => {}}
        goalsMet={[false]}
        onScopeChange={() => {}}
      />
    );
    expect(renderToStaticMarkup(view(SLIDE, undefined))).toBe(renderToStaticMarkup(bare));
  });
});

describe('a slide on a beat cursor', () => {
  it('counts the beats the test below leans on', () => {
    expect(beatsOf(SLIDE)).toHaveLength(BEATS.exercise);
  });

  it('keeps every piece in the page and hides what has not come yet', () => {
    render(view(SLIDE, 0));
    for (const text of [
      'One.',
      'Two.',
      'Mind it.',
      'Charge',
      'Solve it',
      'Take 3 from both sides',
      'Halve both sides',
      'Half of eight',
      'Check it.',
      'start here',
      'shrink it',
      'Shrink h',
      'Why can we divide?',
    ])
      expect(hidden(text), text).toBe(true);
  });

  it('shows the first paragraph and keeps the second one’s place', () => {
    render(view(SLIDE, BEATS.one));
    expect(hidden('One.')).toBe(false);
    expect(hidden('Two.')).toBe(true);
  });

  it('reveals a callout and a law one each', () => {
    const { rerender } = render(view(SLIDE, BEATS.two));
    expect(hidden('Mind it.')).toBe(true);
    rerender(view(SLIDE, BEATS.callout));
    expect(hidden('Mind it.')).toBe(false);
    expect(hidden('Charge')).toBe(true);
    rerender(view(SLIDE, BEATS.law));
    expect(hidden('Charge')).toBe(false);
  });

  it('reveals a worked solution a step at a time, its detail on its own beat', () => {
    const { rerender } = render(view(SLIDE, BEATS.step1));
    expect(hidden('Solve it')).toBe(false);
    expect(hidden('Take 3 from both sides')).toBe(false);
    expect(hidden('Halve both sides')).toBe(true);
    rerender(view(SLIDE, BEATS.step2));
    expect(hidden('Halve both sides')).toBe(false);
    expect(hidden('Half of eight')).toBe(true);
    rerender(view(SLIDE, BEATS.detail));
    expect(hidden('Half of eight')).toBe(false);
    expect(hidden('Check it.')).toBe(true);
    rerender(view(SLIDE, BEATS.closing));
    expect(hidden('Check it.')).toBe(false);
  });

  it('drops the worked buttons, the timeline controls and the hint', () => {
    render(view(SLIDE, BEATS.tl1));
    expect(screen.queryByRole('button', { name: 'Next step' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Show all steps' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Show the steps in between' })).toBeNull();
    expect(screen.queryByText('Play')).toBeNull();
    expect(screen.queryByText('1/3')).toBeNull();
    expect(screen.queryByText('Hint')).toBeNull();
    expect(screen.queryByText('look left')).toBeNull();
  });

  it('shows the timeline step’s narration and hides the others in place', () => {
    const { rerender } = render(view(SLIDE, BEATS.scene));
    expect(hidden('start here')).toBe(false);
    expect(hidden('shrink it')).toBe(true);
    rerender(view(SLIDE, BEATS.tl1));
    expect(hidden('start here')).toBe(true);
    expect(hidden('shrink it')).toBe(false);
  });

  it('plays a single timeline step as a tween and folds a jump', () => {
    vi.useFakeTimers();
    const { rerender } = render(view(SLIDE, BEATS.scene));
    expect(readout()).toBe('1');

    rerender(view(SLIDE, BEATS.tl1));
    expect(readout()).toBe('1');
    act(() => {
      vi.advanceTimersByTime(2000);
    });
    expect(readout()).toBe('0.6');

    rerender(view(SLIDE, BEATS.scene));
    act(() => {
      vi.advanceTimersByTime(2000);
    });
    expect(readout()).toBe('1');

    rerender(view(SLIDE, BEATS.tl2));
    expect(readout()).toBe('0.2');
    expect(hidden('shrink it more')).toBe(false);
  });

  it('reveals the goals, then the exercise even though its goal is not met', () => {
    const { rerender } = render(view(SLIDE, BEATS.tl2));
    expect(hidden('Shrink h')).toBe(true);
    rerender(view(SLIDE, BEATS.goals));
    expect(hidden('Shrink h')).toBe(false);
    expect(hidden('Why can we divide?')).toBe(true);
    rerender(view(SLIDE, BEATS.exercise));
    expect(hidden('Why can we divide?')).toBe(false);
  });

  it('hides it all again going back to zero', () => {
    const { rerender } = render(view(SLIDE, BEATS.exercise));
    expect(hidden('One.')).toBe(false);
    rerender(view(SLIDE, 0));
    expect(hidden('One.')).toBe(true);
    expect(hidden('Why can we divide?')).toBe(true);
  });

  it('brings a revealed piece in with the reveal animation', () => {
    const { rerender } = render(view(SLIDE, BEATS.callout));
    const aside = () => screen.getByText('Mind it.').closest('aside')!;
    expect(aside().className).toContain('animate-reveal');
    rerender(view(SLIDE, BEATS.one));
    expect(aside().className).toContain('invisible');
    expect(aside().className).not.toContain('animate-reveal');
  });
});

describe('a slide in the studio split', () => {
  const split = (slide: SlideIR, beat?: number) => (
    <SlideView
      slide={slide}
      value={null}
      checked={false}
      correct={null}
      onChange={() => {}}
      goalsMet={[false]}
      onScopeChange={() => {}}
      beat={beat}
      split
    />
  );

  it('puts the scene in its own column and everything else, in order, in the first', () => {
    const { container } = render(split(SLIDE, BEATS.exercise));
    const text = container.querySelector('[data-column="text"]')!;
    expect(text.querySelector('input[type="range"]')).toBeNull();
    expect(text.nextElementSibling!.querySelector('input[type="range"]')).not.toBeNull();
    const order = ['One.', 'Mind it.', 'Charge', 'Solve it', 'Shrink h', 'Why can we divide?'];
    const at = order.map((t) => text.textContent!.indexOf(t));
    expect(at.every((n) => n >= 0)).toBe(true);
    expect([...at].sort((a, b) => a - b)).toEqual(at);
  });

  it('keeps the scene pinned while the text column scrolls', () => {
    const { container } = render(split(SLIDE, 0));
    expect(
      container.querySelector('[data-column="text"]')!.nextElementSibling!.className
    ).toContain('sticky');
  });

  it('leaves a slide with no scene in the one column', () => {
    const plain = slideOf('    > Only words.');
    const html = renderToStaticMarkup(split(plain));
    expect(html).not.toContain('data-column');
    expect(html).toBe(renderToStaticMarkup(view(plain)));
  });

  it('changes nothing for the student view, which never asks for it', () => {
    const html = renderToStaticMarkup(view(SLIDE));
    expect(html).not.toContain('data-column');
    expect(html).not.toContain('grid-cols-2');
    expect(html).not.toContain('sticky');
  });

  it('still reveals on the beat cursor and plays the timeline in the second column', () => {
    const { rerender } = render(split(SLIDE, BEATS.scene));
    expect(hidden('start here')).toBe(false);
    expect(hidden('shrink it')).toBe(true);
    rerender(split(SLIDE, BEATS.tl1));
    expect(hidden('shrink it')).toBe(false);
  });
});
