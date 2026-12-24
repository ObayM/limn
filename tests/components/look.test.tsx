import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { compile } from '@/engine/lang';
import { LocaleProvider, LookProvider, Scene, bookNames } from '@/react';
import InputLayer from '@/engine/renderers/svg/InputLayer';
import RichText from '@/components/lesson/RichText';

const dark = (inside: React.ReactNode) =>
  render(<LookProvider theme="dark">{inside}</LookProvider>);

const draggable = () =>
  compile(`scene plane {
  x: [-4, 4]
  y: [-4, 4]
  param a = 0 { range: [-4, 4] }
  point p = (a, 0) { drag: x -> a, label: "P (\${a}, 0)" }
}`);

describe('the look', () => {
  it('is off until a provider asks for it', () => {
    const { container } = render(<Scene ir={draggable()} />);
    expect(container.querySelector('[data-look]')).toBeNull();
  });

  it('marks the outermost root with its theme', () => {
    const { container } = render(
      <LookProvider theme="light">
        <Scene ir={draggable()} />
      </LookProvider>
    );
    expect(container.querySelectorAll('[data-look="light"]')).toHaveLength(1);
  });

  it('keeps the point under the finger where it was grabbed', () => {
    dark(<Scene ir={draggable()} />);
    const handle = screen.getByRole('slider');
    const at = () => handle.getAttribute('aria-valuetext');
    const point = (on: Element | Window, type: string, clientX: number) =>
      fireEvent(on, new MouseEvent(type, { clientX, clientY: 130, bubbles: true }));
    point(handle, 'pointerdown', 330);
    point(window, 'pointermove', 330);
    expect(at()).toBe('(0, 0)');
    point(window, 'pointermove', 430);
    expect(at()).not.toBe('(0, 0)');
    point(window, 'pointerup', 430);
  });

  it('shows the dragged value once, beside the title', () => {
    dark(<Scene ir={draggable()} title="Slide it" />);
    expect(screen.getByText('Slide it')).toBeInTheDocument();
    expect(screen.getAllByText('P (0, 0)')).toHaveLength(1);
    fireEvent.keyDown(screen.getByRole('slider'), { key: 'ArrowRight' });
    expect(screen.queryByText('P (0, 0)')).toBeNull();
  });

  it('plots a point on a tap, so a scroll that starts on the scene plots nothing', () => {
    const onChange = vi.fn();
    const cx = {
      toX: (v: number) => v,
      toY: (v: number) => v,
      fromX: (v: number) => v,
      fromY: (v: number) => v,
      W: 100,
      H: 100,
      xDomain: [0, 100] as [number, number],
      yDomain: [0, 100] as [number, number],
    };
    const svgRef = { current: null };
    const layer = <InputLayer {...{ cx, svgRef, onChange }} mode="points" value={null} />;
    dark(<svg>{layer}</svg>);
    fireEvent.pointerDown(screen.getByRole('application'));
    expect(onChange).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('application'));
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  it('writes Arabic maths with the book letters, and the names it is given', () => {
    const text = 'الزمن $t$ والعدد $n$';
    const prose = (look: boolean) => {
      const inner = <RichText>{text}</RichText>;
      const { container } = render(
        <LocaleProvider lang="ar">
          {look ? (
            <LookProvider theme="dark" names={bookNames(text)}>
              {inner}
            </LookProvider>
          ) : (
            inner
          )}
        </LocaleProvider>
      );
      return [...container.querySelectorAll('math')].map((m) => m.textContent);
    };
    expect(prose(true)).toEqual(['ز', 'ں']);
    expect(prose(false)).toEqual(['ن', 'ن']);
  });
});
