import React from 'react';
import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { compile } from '@/engine/lang';
import { Scene } from '@/engine';

const circuit = (battery: string, state = '') =>
  compile(`scene circuit {
  x: [-1, 9]
  y: [-1, 5]
${state}
  battery B = (0, 0) -> (0, 4) { ${battery} }
  wire (0, 4) -> (8, 4)
  resistor R = (8, 4) -> (8, 0) { ohm: 4 }
  wire (8, 0) -> (0, 0)
}`);

const box = (c: HTMLElement) => c.querySelector('rect[stroke-dasharray]');

describe('a battery with inner', () => {
  it('draws its internal resistance in a dashed box, labelled r', () => {
    const { container } = render(<Scene ir={circuit('emf: 12, rin: 2, inner')} />);
    expect(box(container)).not.toBeNull();
    expect(screen.getByText('r')).toBeInTheDocument();
  });

  it('draws nothing extra when inner is false, or not asked for', () => {
    const off = render(<Scene ir={circuit('emf: 12, rin: 2, inner: false')} />);
    expect(box(off.container)).toBeNull();
    expect(screen.queryByText('r')).toBeNull();
    off.unmount();
    const plain = render(<Scene ir={circuit('emf: 12, rin: 2')} />);
    expect(box(plain.container)).toBeNull();
  });

  it('follows a bool, so a toggle can show it', () => {
    const on = render(
      <Scene ir={circuit('emf: 12, rin: 2, inner: inside', 'bool inside = true')} />
    );
    expect(box(on.container)).not.toBeNull();
    on.unmount();
    const off = render(
      <Scene ir={circuit('emf: 12, rin: 2, inner: inside', 'bool inside = false')} />
    );
    expect(box(off.container)).toBeNull();
  });

  it('is a compile error without rin', () => {
    expect(() => circuit('emf: 12, inner')).toThrow(/inner: needs rin:/);
  });

  it('refuses a name that is not state', () => {
    expect(() => circuit('emf: 12, rin: 2, inner: nope')).toThrow(/nope/);
  });
});
