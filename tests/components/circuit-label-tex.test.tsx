import React from 'react';
import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { compile } from '@/engine/lang';
import { Scene } from '@/engine';

const circuit = (label: string) =>
  compile(`scene circuit {
  x: [-1, 9]
  y: [-1, 5]
  battery B = (0, 0) -> (0, 4) { emf: 12 }
  wire (0, 4) -> (8, 4)
  resistor R = (8, 4) -> (8, 0) { ohm: 4, label: "${label}" }
  wire (8, 0) -> (0, 0)
}`);

describe('a circuit part label', () => {
  it('draws a label wrapped in dollars as TeX, so it can carry a subscript', () => {
    const { container } = render(<Scene ir={circuit('$R_{cd}$')} />);
    const tex = container.querySelector('foreignObject .katex');
    expect(tex).not.toBeNull();
    expect(tex!.querySelector('annotation')!.textContent).toBe('R_{cd}');
    expect(container.querySelector('.msupsub, .vlist')).not.toBeNull();
    expect(screen.queryByText('$R_{cd}$')).toBeNull();
  });

  it('keeps any other label as plain text', () => {
    const { container } = render(<Scene ir={circuit('R1')} />);
    expect(screen.getByText('R1')).toBeInTheDocument();
    expect(container.querySelector('.katex')).toBeNull();
    const money = render(<Scene ir={circuit('costs $5')} />);
    expect(money.getByText('costs $5')).toBeInTheDocument();
    expect(money.container.querySelector('.katex')).toBeNull();
  });
});
