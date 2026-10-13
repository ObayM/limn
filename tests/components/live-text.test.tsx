import React from 'react';
import { describe, it, expect } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { compileLesson } from '@/engine/lang';
import { lessonSchema } from '@/engine/ir/lesson';
import SlideView from '@/components/lesson/SlideView';
import RichText from '@/components/lesson/RichText';

const slide = lessonSchema.parse(
  compileLesson(`lesson "L" {
  slide "s" {
    id: "s"
    > Over [\${R} ohms]{drag:R} the current is **\${12 / R} A**, or $I = \${12 / R}$.
    scene plane {
      x: [0, 10]
      y: [0, 10]
      alt: "nothing much"
      param R = 6 { range: [1, 12], step: 1 }
      slider R
    }
  }
}`)
).slides[0];

const view = () =>
  render(
    <SlideView
      slide={slide}
      value={null}
      checked={false}
      correct={undefined}
      onChange={() => {}}
      goalsMet={[]}
      onScopeChange={undefined}
    />
  );
const pointer = (el: Element, type: string, clientX: number) =>
  fireEvent(el, new MouseEvent(type, { bubbles: true, clientX }));
const inText = () => screen.getAllByRole('slider').find((el) => el.tagName === 'SPAN')!;

describe('live text on a slide', () => {
  it('shows the values the scene starts with, in bold and in math too', () => {
    view();
    expect(inText().textContent).toBe('6 ohms');
    expect(document.querySelector('strong')!.textContent).toBe('2 A');
    expect(document.querySelector('.katex')!.textContent).toContain('I=2');
    expect(document.body.textContent).not.toContain('${');
  });

  it('follows the slider under the scene', () => {
    view();
    fireEvent.change(screen.getAllByRole('slider').find((el) => el.tagName === 'INPUT')!, {
      target: { value: '3' },
    });
    expect(inText().textContent).toBe('3 ohms');
    expect(document.querySelector('strong')!.textContent).toBe('4 A');
  });

  it('is a slider you drag sideways, a step at a time, inside its range', () => {
    view();
    const el = inText();
    expect(el.getAttribute('aria-valuenow')).toBe('6');
    expect(el.getAttribute('aria-valuemin')).toBe('1');
    expect(el.getAttribute('aria-valuemax')).toBe('12');

    pointer(el, 'pointerdown', 100);
    pointer(el, 'pointermove', 100 + 16 * 2);
    expect(inText().textContent).toBe('8 ohms');
    pointer(el, 'pointermove', 2000);
    expect(inText().textContent).toBe('12 ohms');
    pointer(el, 'pointerup', 2000);
    pointer(el, 'pointermove', 0);
    expect(inText().textContent).toBe('12 ohms');
  });

  it('moves with the arrow keys, Home and End', () => {
    view();
    fireEvent.keyDown(inText(), { key: 'ArrowLeft' });
    expect(inText().textContent).toBe('5 ohms');
    fireEvent.keyDown(inText(), { key: 'ArrowUp' });
    fireEvent.keyDown(inText(), { key: 'ArrowRight' });
    expect(inText().textContent).toBe('7 ohms');
    fireEvent.keyDown(inText(), { key: 'Home' });
    expect(inText().textContent).toBe('1 ohms');
    fireEvent.keyDown(inText(), { key: 'End' });
    expect(document.querySelector('strong')!.textContent).toBe('1 A');
  });

  it('is plain text where no scene is around it', () => {
    render(<RichText>{'Over [six ohms]{drag:R} it is ${12 / R}.'}</RichText>);
    expect(screen.queryByRole('slider')).toBeNull();
    expect(document.body.textContent).toBe('Over six ohms it is ${12 / R}.');
  });
});
