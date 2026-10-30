import React from 'react';
import { describe, it, expect } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { compile } from '@/engine/lang';
import { Scene } from '@/engine';

const space = (body: string) =>
  compile(`scene space3 {
  x: [-4, 4]
  y: [-4, 4]
  z: [-4, 4]
  param a = 0 { range: [-3, 3] }
  param b = 0 { range: [-3, 3] }
  param c = 1 { range: [-3, 3] }
${body}
}`);

const pointer = (el: Element | Window, type: string, clientX: number, clientY: number) =>
  fireEvent(el, new MouseEvent(type, { bubbles: true, clientX, clientY }));

const perUnit = (container: HTMLElement, axis: number) => {
  const line = container.querySelectorAll('svg line')[axis];
  const [x1, y1, x2, y2] = ['x1', 'y1', 'x2', 'y2'].map((k) => Number(line.getAttribute(k)));
  return [(x2 - x1) / 8, (y2 - y1) / 8];
};
const grabOf = (handle: HTMLElement) => {
  const grab = handle.querySelector('circle[fill="transparent"]')!;
  return { grab, at: ['cx', 'cy'].map((k) => Number(grab.getAttribute(k))) };
};

describe('dragging a point3', () => {
  it('gives a draggable point a focusable handle and leaves a still one alone', () => {
    render(
      <Scene
        ir={space(
          '  point3 P = (a, 0, c) { drag: x -> a, label: "move me" }\n  point3 Q = (1, 1, 1) { label: "still" }'
        )}
      />
    );
    const handle = screen.getByRole('slider', { name: 'move me' });
    expect(handle.getAttribute('tabindex')).toBe('0');
    expect(handle.getAttribute('aria-valuetext')).toBe('(0, 0, 1)');
    expect(screen.getAllByRole('slider')).toHaveLength(1);
  });

  it('can be grabbed through a face painted in front of it', () => {
    const { container } = render(
      <Scene
        ir={space(
          '  point3 P = (a, 0, c) { drag: x -> a }\n  polygon3 f = [(-4, 4, -4), (4, 4, -4), (4, 4, 4)] { opacity: 0.3 }'
        )}
      />
    );
    expect(container.querySelector('[data-obj="f"]')!.getAttribute('pointer-events')).toBe('none');
    expect(container.querySelector('[data-obj="P"]')!.getAttribute('pointer-events')).toBeNull();
  });

  it('steps along its one axis with the arrow keys, faster with shift', () => {
    render(<Scene ir={space('  point3 P = (a, 0, c) { drag: x -> a, snap: 0.5 }')} />);
    const handle = screen.getByRole('slider', { name: 'P' });
    fireEvent.keyDown(handle, { key: 'ArrowRight' });
    expect(handle.getAttribute('aria-valuetext')).toBe('(0.5, 0, 1)');
    fireEvent.keyDown(handle, { key: 'ArrowDown' });
    expect(handle.getAttribute('aria-valuetext')).toBe('(0, 0, 1)');
    fireEvent.keyDown(handle, { key: 'ArrowUp', shiftKey: true });
    expect(handle.getAttribute('aria-valuetext')).toBe('(2.5, 0, 1)');
    fireEvent.keyDown(handle, { key: 'ArrowRight', shiftKey: true });
    expect(handle.getAttribute('aria-valuetext')).toBe('(3, 0, 1)');
  });

  it('moves across its plane: left and right for the first axis, up and down for the second', () => {
    render(<Scene ir={space('  point3 P = (a, 0, c) { drag: xz -> (a, c), snap: 1 }')} />);
    const handle = screen.getByRole('slider', { name: 'P' });
    fireEvent.keyDown(handle, { key: 'ArrowLeft' });
    fireEvent.keyDown(handle, { key: 'ArrowUp' });
    expect(handle.getAttribute('aria-valuetext')).toBe('(-1, 0, 2)');
  });

  it('follows a pointer along the axis as it looks on screen, snapped and kept in range', () => {
    const { container } = render(
      <Scene ir={space('  point3 P = (a, b, c) { drag: x -> a, snap: 0.5 }')} />
    );
    const handle = screen.getByRole('slider', { name: 'P' });
    const {
      grab,
      at: [px, py],
    } = grabOf(handle);
    const [ux, uy] = perUnit(container, 0);

    pointer(grab, 'pointerdown', px, py);
    pointer(window, 'pointermove', px + 2 * ux - 20 * uy, py + 2 * uy + 20 * ux);
    expect(handle.getAttribute('aria-valuetext')).toBe('(2, 0, 1)');
    pointer(window, 'pointermove', px + 40 * ux, py + 40 * uy);
    expect(handle.getAttribute('aria-valuetext')).toBe('(3, 0, 1)');
    pointer(window, 'pointerup', px + 40 * ux, py + 40 * uy);
    pointer(window, 'pointermove', px, py);
    expect(handle.getAttribute('aria-valuetext')).toBe('(3, 0, 1)');
  });

  it('follows a pointer across its plane, keeping its height', () => {
    const { container } = render(
      <Scene ir={space('  point3 P = (a, b, c) { drag: xy -> (a, b), snap: 0.5 }')} />
    );
    const handle = screen.getByRole('slider', { name: 'P' });
    const {
      grab,
      at: [px, py],
    } = grabOf(handle);
    const [xx, xy] = perUnit(container, 0);
    const [yx, yy] = perUnit(container, 1);

    pointer(grab, 'pointerdown', px, py);
    pointer(window, 'pointermove', px - 1.5 * xx + 2 * yx, py - 1.5 * xy + 2 * yy);
    expect(handle.getAttribute('aria-valuetext')).toBe('(-1.5, 2, 1)');
    pointer(window, 'pointerup', 0, 0);
  });
});
