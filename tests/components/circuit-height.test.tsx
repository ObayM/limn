import React from 'react';
import { describe, it, expect } from 'vitest';
import { render, fireEvent, screen } from '@testing-library/react';
import { compile } from '@/engine/lang';
import { Scene } from '@/engine';

const circuit = (head: string) =>
  compile(`scene circuit {
  x: [-1, 9]
  y: [-1, 5]
${head}
  battery B = (0, 0) -> (0, 4) { emf: 12 }
  wire (0, 4) -> (8, 4)
  resistor R = (8, 4) -> (8, 0) { ohm: 4 }
  wire (8, 0) -> (0, 0)
}`);

describe('the height view toggle', () => {
  it('compiles the flag onto the space', () => {
    expect(circuit('  height').space.height).toBe(true);
    expect(circuit('').space.height).toBeUndefined();
  });

  it('only means something in a circuit', () => {
    expect(() => compile('scene plane {\n  x: [0, 1]\n  y: [0, 1]\n  height\n}')).toThrow(
      /height: only means something in a scene circuit/
    );
  });

  it('shows a flat | height toggle with the flag and none without', () => {
    const { container, unmount } = render(<Scene ir={circuit('  height')} />);
    expect(screen.getAllByRole('radio').map((r) => r.textContent)).toEqual(['flat', 'height']);
    expect(screen.getByRole('radio', { name: 'flat' }).getAttribute('aria-checked')).toBe('true');
    expect(container.querySelector('[data-beads]')).toBeTruthy();
    unmount();
    render(<Scene ir={circuit('')} />);
    expect(screen.queryAllByRole('radio')).toEqual([]);
  });

  it('swaps the flat drawing for the lifted one and back', () => {
    const { container } = render(<Scene ir={circuit('  height')} />);
    fireEvent.click(screen.getByRole('radio', { name: 'height' }));
    expect(container.querySelector('[data-beads]')).toBeNull();
    expect(container.querySelectorAll('svg line').length).toBeGreaterThan(10);
    expect(screen.getByRole('radio', { name: 'height' }).getAttribute('aria-checked')).toBe('true');
    fireEvent.click(screen.getByRole('radio', { name: 'flat' }));
    expect(container.querySelector('[data-beads]')).toBeTruthy();
  });

  it('turns the view with the arrow keys', () => {
    const { container } = render(<Scene ir={circuit('  height')} />);
    fireEvent.click(screen.getByRole('radio', { name: 'height' }));
    const before = container.querySelector('svg')!.innerHTML;
    const view = container.querySelector('[tabindex="0"]')!;
    fireEvent.keyDown(view, { key: 'ArrowRight' });
    expect(container.querySelector('svg')!.innerHTML).not.toBe(before);
  });
});
