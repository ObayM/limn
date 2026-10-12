import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, fireEvent, screen, act } from '@testing-library/react';
import { compile } from '@/engine/lang';
import { Scene } from '@/engine';
import Beads, { BEAD_GAP } from '@/engine/renderers/svg/circuit/Beads';

const circuit = (head: string, battery = '') =>
  compile(`scene circuit {
  x: [-1, 9]
  y: [-1, 5]
${head}
  battery B = (0, 0) -> (0, 4) { emf: 12${battery} }
  wire (0, 4) -> (8, 4)
  resistor R = (8, 4) -> (8, 0) { ohm: 4 }
  wire (8, 0) -> (0, 0)
}`);

const streams = (container: HTMLElement) => {
  const all = [...container.querySelectorAll('[data-beads]')];
  return {
    conventional: all.filter((g) => g.getAttribute('data-beads') === '').length,
    electrons: all.filter((g) => g.getAttribute('data-beads') === 'electrons').length,
  };
};

afterEach(() => {
  vi.useRealTimers();
});

describe('which charge carriers a circuit draws', () => {
  it('draws the conventional current unless told otherwise', () => {
    const { container } = render(<Scene ir={circuit('')} />);
    expect(streams(container)).toEqual({ conventional: 4, electrons: 0 });
  });

  it('draws electrons instead, in the charge colour', () => {
    const { container } = render(<Scene ir={circuit('  carriers: electrons')} />);
    expect(streams(container)).toEqual({ conventional: 0, electrons: 4 });
    const dot = container.querySelector('[data-beads="electrons"] circle');
    expect(dot?.getAttribute('fill')).toBe('var(--scene-charge)');
  });

  it('draws both streams side by side on every part', () => {
    const { container } = render(<Scene ir={circuit('  carriers: both')} />);
    expect(streams(container)).toEqual({ conventional: 4, electrons: 4 });
    const wire = container.querySelectorAll('[data-beads]');
    const y = (g: Element) => Number(g.querySelector('circle')?.getAttribute('cy'));
    const top = [...wire].filter((g) => {
      const ys = [...g.querySelectorAll('circle')].map((c) => c.getAttribute('cy'));
      return new Set(ys).size === 1;
    });
    const rows = new Set(top.map(y));
    expect(rows.size).toBeGreaterThan(2);
  });

  it('follows a picker, so the student can flip the view', () => {
    const { container } = render(
      <Scene
        ir={circuit(
          '  carriers: view\n  choice view = "conventional" { options: ["conventional", "electrons", "both"] }\n  picker view { labels: ["التيار", "الإلكترونات", "الاتنين"] }'
        )}
      />
    );
    expect(streams(container)).toEqual({ conventional: 4, electrons: 0 });
    fireEvent.click(screen.getByRole('radio', { name: /الإلكترونات/ }));
    expect(streams(container)).toEqual({ conventional: 0, electrons: 4 });
    fireEvent.click(screen.getByRole('radio', { name: /الاتنين/ }));
    expect(streams(container)).toEqual({ conventional: 4, electrons: 4 });
  });
});

describe('which way the beads travel', () => {
  const travel = (electrons: boolean) => {
    vi.useFakeTimers({ toFake: ['requestAnimationFrame', 'cancelAnimationFrame', 'performance'] });
    const { container, unmount } = render(
      <svg>
        <Beads from={[0, 0]} to={[240, 0]} current={1} iref={1} offset={0} electrons={electrons} />
      </svg>
    );
    const x = () => Number(container.querySelectorAll('circle')[1].getAttribute('cx'));
    const before = x();
    act(() => {
      vi.advanceTimersByTime(96);
    });
    const step = (((x() - before) % BEAD_GAP) + BEAD_GAP) % BEAD_GAP;
    unmount();
    return step;
  };

  it('moves conventional beads from the first end to the second', () => {
    const step = travel(false);
    expect(step).toBeGreaterThan(1);
    expect(step).toBeLessThan(BEAD_GAP / 2);
  });

  it('moves both kinds the same distance', () => {
    expect(travel(false) + travel(true)).toBeCloseTo(BEAD_GAP, 5);
  });

  it('moves electrons the other way at the same speed', () => {
    const step = travel(true);
    expect(step).toBeGreaterThan(BEAD_GAP / 2);
    expect(step).toBeLessThan(BEAD_GAP - 1);
  });
});

describe('battery terminals', () => {
  it('are unmarked by default and get + and − with signs', () => {
    const plain = render(<Scene ir={circuit('')} />);
    expect(plain.queryByText('+')).toBeNull();
    plain.unmount();

    render(<Scene ir={circuit('', ', signs')} />);
    expect(screen.getByText('+')).toBeInTheDocument();
    expect(screen.getByText('−')).toBeInTheDocument();
  });
});
