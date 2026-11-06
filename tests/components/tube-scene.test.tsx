import React from 'react';
import { describe, it, expect } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { compile } from '@/engine/lang';
import { Scene } from '@/engine';

const ir = compile(`scene plane {
  x: [-4, 4]
  y: [-2, 6]
  aspect: equal
  axes: false
  param amount = 0 { range: [0, 1] }
  bool fizz = false
  param shade = 0 { range: [0, 1] }
  tube t = (0, 0) {
    liquid: colourless, turn: milky, mix: shade, solid: white, amount: amount, settled: true, bubbles: fizz
  }
  button "add" { set: { amount: 1, fizz: 1, shade: 1 } }
}`);

const opacity = (container: HTMLElement, selector: string) =>
  [...container.querySelectorAll<HTMLElement>(selector)].map((n) => n.style.opacity);

describe('pressing add on a tube', () => {
  it('brings the precipitate up from nothing', () => {
    const { container } = render(<Scene ir={ir} />);
    const settled = '[data-obj="t_solid_obj"] g.tube-heap';
    expect(opacity(container, settled)).toEqual(['0']);
    fireEvent.click(screen.getByRole('button', { name: 'add' }));
    expect(opacity(container, settled)).toEqual(['1']);
  });

  it('turns the liquid by the turn colour', () => {
    const { container } = render(<Scene ir={ir} />);
    const turn = '[data-obj="t_liquid_obj"] rect.tube-fade';
    expect(opacity(container, turn)).toEqual(['0']);
    fireEvent.click(screen.getByRole('button', { name: 'add' }));
    expect(opacity(container, turn)).toEqual(['1']);
  });

  it('starts the bubbles, and only then', () => {
    const { container } = render(<Scene ir={ir} />);
    expect(container.querySelectorAll('.tube-bubble')).toHaveLength(0);
    fireEvent.click(screen.getByRole('button', { name: 'add' }));
    expect(container.querySelectorAll('.tube-bubble').length).toBeGreaterThan(0);
  });
});
