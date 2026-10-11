import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, fireEvent, screen, act } from '@testing-library/react';
import { compile } from '@/engine/lang';
import { Scene } from '@/engine';
import { MathNotationProvider } from '@/engine/artex/context';

const ir = () =>
  compile(`scene circuit {
  x: [-1, 9]
  y: [-1, 5]
  probe
  bool k = true
  param r = 4 { range: [1, 12], step: 1 }
  battery B = (0, 0) -> (0, 4) { emf: 12 }
  switch S = (0, 4) -> (8, 4) { closed: k }
  resistor R = (8, 4) -> (8, 0) { ohm: r }
  ammeter A = (8, 0) -> (4, 0)
  wire (4, 0) -> (0, 0)
  slider r
}`);

const meter = () => screen.getByText(/ A( [↑↓])?$/).textContent;

afterEach(() => {
  vi.useRealTimers();
});

describe('a circuit scene in the browser', () => {
  it('cuts the current when the switch is tapped', () => {
    render(<Scene ir={ir()} />);
    expect(meter()).toBe('3.00 A');
    fireEvent.click(screen.getByRole('switch', { name: 'switch S' }));
    expect(screen.getByRole('switch', { name: 'switch S' })).toHaveAttribute(
      'aria-checked',
      'false'
    );
    expect(meter()).toMatch(/^0\.00 A/);
  });

  it('flips the switch from the keyboard too', () => {
    render(<Scene ir={ir()} />);
    fireEvent.keyDown(screen.getByRole('switch', { name: 'switch S' }), { key: 'Enter' });
    expect(meter()).toMatch(/^0\.00 A/);
  });

  it('marks a meter that just went down, then lets the arrow settle', () => {
    vi.useFakeTimers();
    render(<Scene ir={ir()} />);
    fireEvent.change(screen.getByRole('slider'), { target: { value: '6' } });
    expect(meter()).toBe('2.00 A ↓');
    act(() => {
      vi.advanceTimersByTime(2600);
    });
    expect(meter()).toBe('2.00 A');
    fireEvent.change(screen.getByRole('slider'), { target: { value: '3' } });
    expect(meter()).toBe('4.00 A ↑');
  });

  it('reads the voltage between two probed points, red lead first', () => {
    render(<Scene ir={ir()} />);
    expect(screen.getByText('probe: tap two points')).toBeInTheDocument();
    const points = screen.getAllByRole('button', { name: /probe point/ });
    fireEvent.click(points[0]);
    expect(screen.getByText('probe: tap one more')).toBeInTheDocument();
    fireEvent.click(points[1]);
    expect(screen.getByText('probe: −12.00 V')).toBeInTheDocument();
    fireEvent.click(points[2]);
    expect(screen.getByText('probe: tap one more')).toBeInTheDocument();
  });

  it('draws beads on every conducting part', () => {
    const { container } = render(<Scene ir={ir()} />);
    expect(container.querySelectorAll('[data-beads]').length).toBe(5);
  });

  it("keeps an open switch's beads in place, just hidden, so they stay in step", () => {
    const { container } = render(<Scene ir={ir()} />);
    fireEvent.click(screen.getByRole('switch', { name: 'switch S' }));
    const beads = container.querySelectorAll('[data-beads]');
    expect(beads.length).toBe(5);
    expect([...beads].filter((b) => b.getAttribute('visibility') === 'hidden')).toHaveLength(1);
  });

  it('keeps the meter in Arabic digits while its arrow shows', () => {
    vi.useFakeTimers();
    render(
      <MathNotationProvider notation="ar">
        <Scene ir={ir()} />
      </MathNotationProvider>
    );
    fireEvent.change(screen.getByRole('slider'), { target: { value: '6' } });
    const text = screen.getByText(/↓$/).textContent ?? '';
    expect(text).toContain('٢٫٠٠');
    expect(text).not.toMatch(/\d/);
  });

  it('reads a balanced bridge as zero, not minus zero', () => {
    render(
      <Scene
        ir={compile(`scene circuit {
  x: [-1, 9]
  y: [-1, 5]
  probe
  battery B = (0, 0) -> (0, 4) { emf: 9 }
  wire (0, 4) -> (4, 4)
  resistor R1 = (4, 4) -> (2, 2) { ohm: 3 }
  resistor R2 = (2, 2) -> (4, 0) { ohm: 7 }
  resistor R3 = (4, 4) -> (6, 2) { ohm: 3 }
  resistor R4 = (6, 2) -> (4, 0) { ohm: 7 }
  resistor G = (2, 2) -> (6, 2) { ohm: 5 }
  wire (4, 0) -> (0, 0)
}`)}
      />
    );
    const points = screen.getAllByRole('button', { name: /probe point/ });
    fireEvent.click(points[3]);
    fireEvent.click(points[5]);
    expect(screen.getByText(/^probe: /).textContent).toBe('probe: 0.00 V');
  });
});
