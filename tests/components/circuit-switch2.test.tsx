import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, it, expect } from 'vitest';
import { render, fireEvent, screen } from '@testing-library/react';
import { compile } from '@/engine/lang';
import { Scene } from '@/engine';

const circuit = (to: string, state = 'bool k = false') =>
  compile(`scene circuit {
  x: [-1, 9]
  y: [-2, 6]
  ${state}
  battery B = (0, 0) -> (0, 4) { emf: 12 }
  ammeter A = (0, 4) -> (3, 4)
  switch2 S = (6, 5) -> (3, 4) -> (6, 3) { to: ${to} }
  lamp L1 = (6, 5) -> (8, 5) { ohm: 6 }
  lamp L2 = (6, 3) -> (8, 3) { ohm: 12 }
  wire (8, 5) -> (8, 3)
  wire (8, 3) -> (8, 0) -> (0, 0)
}`);

const lever = (html: string) => html.match(/rotate\((-?[\d.]+)deg\)/)?.[1];

describe('a switch2', () => {
  it('draws the lever on the first throw, then on the last', () => {
    const first = renderToStaticMarkup(<Scene ir={circuit('k')} />);
    const last = renderToStaticMarkup(<Scene ir={circuit('k', 'bool k = true')} />);
    expect(first).toContain('data-throw="0"');
    expect(last).toContain('data-throw="1"');
    const [a, b] = [Number(lever(first)), Number(lever(last))];
    expect(Number.isFinite(a) && Number.isFinite(b)).toBe(true);
    expect(a).not.toBe(b);
    expect(a).toBeLessThan(b);
  });

  it('puts a contact at the pivot and at both throws', () => {
    const { container } = render(<Scene ir={circuit('k')} />);
    const contacts = [...container.querySelectorAll('circle[r="3.5"]')];
    expect(contacts.length).toBeGreaterThanOrEqual(3);
  });

  it('flips when the lever is tapped, and the ammeter follows', () => {
    const { container } = render(<Scene ir={circuit('k')} />);
    const texts = () => [...container.querySelectorAll('text')].map((t) => t.textContent);
    expect(texts()).toContain('2.00 A');
    const toggle = screen.getByRole('switch', { name: 'switch S' });
    expect(toggle).toHaveAttribute('aria-checked', 'false');
    fireEvent.click(toggle);
    expect(screen.getByRole('switch', { name: 'switch S' })).toHaveAttribute(
      'aria-checked',
      'true'
    );
    expect(container.querySelector('[data-throw="1"]')).not.toBeNull();
    expect(texts()).toContain('1.00 A ↓');
  });

  it('flips from the keyboard too', () => {
    render(<Scene ir={circuit('k')} />);
    fireEvent.keyDown(screen.getByRole('switch', { name: 'switch S' }), { key: ' ' });
    expect(screen.getByRole('switch', { name: 'switch S' })).toHaveAttribute(
      'aria-checked',
      'true'
    );
  });

  it('cannot be tapped when to: is an expression', () => {
    const { container } = render(<Scene ir={circuit('n > 1', 'param n = 2')} />);
    expect(screen.queryByRole('switch')).toBeNull();
    expect(container.querySelector('[data-throw="1"]')).not.toBeNull();
  });
});
