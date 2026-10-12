import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { compileLesson } from '@/engine/lang';
import { lessonSchema } from '@/engine/ir/lesson';
import SlideView from '@/components/lesson/SlideView';

const slide = lessonSchema.parse(
  compileLesson(`lesson "L" {
  slide "s" {
    > the first view
    scene plane {
      x: [0, 4]
      y: [0, 4]
      alt: "top"
      param t = 1 { range: [0, 4], step: 1 }
      label at (1, 3) = "u is \${u}"
      slider t { label: "tee" }
    }
    > the same numbers, again
    scene plane {
      x: [0, 4]
      y: [0, 4]
      alt: "below"
      param u = 2 { range: [0, 4], step: 1 }
      label at (1, 3) = "t is \${t}"
      slider u { label: "you" }
    }
    goal "Push u to 4" { when: u > 3 }
  }
}`)
).slides[0];

const view = (onScopeChange = () => {}) => (
  <SlideView
    slide={slide}
    value={null}
    checked={false}
    correct={null}
    onChange={() => {}}
    goalsMet={[false]}
    onScopeChange={onScopeChange}
  />
);

describe('scenes between the text', () => {
  it('renders each scene where it was written, with its own slider', () => {
    const { container } = render(view());
    const order = [...container.querySelectorAll('.rich-text, svg[role="group"]')].map((el) =>
      el.tagName.toLowerCase() === 'svg' ? 'scene' : el.textContent
    );
    expect(order).toEqual([
      'the first view',
      'scene',
      'the same numbers, again',
      'scene',
      'Push u to 4',
    ]);
    expect(screen.getAllByRole('slider')).toHaveLength(2);
  });

  it('drives one scene from the slider under the other', () => {
    const onScope = vi.fn();
    render(view(onScope));
    expect(screen.getByText('u is 2')).toBeInTheDocument();
    fireEvent.change(screen.getByRole('slider', { name: /you/ }), { target: { value: '4' } });
    expect(screen.getByText('u is 4')).toBeInTheDocument();
    fireEvent.change(screen.getByRole('slider', { name: /tee/ }), { target: { value: '3' } });
    expect(screen.getByText('t is 3')).toBeInTheDocument();
    expect(onScope).toHaveBeenLastCalledWith(expect.objectContaining({ t: 3, u: 4 }));
  });
});
