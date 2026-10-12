import React from 'react';
import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { compile } from '@/engine/lang';
import { Scene } from '@/engine';

const circuit = (ohm: number) =>
  compile(`scene circuit {
  x: [-1, 9]
  y: [-1, 5]
  battery B = (0, 0) -> (0, 4) { emf: 1 }
  wire (0, 4) -> (8, 4)
  resistor R = (8, 4) -> (8, 0) { ohm: ${ohm} }
  ammeter A = (8, 0) -> (4, 0)
  wire (4, 0) -> (0, 0)
}`);

describe('an ammeter on a small current', () => {
  it('reads milliamps instead of rounding to 0.01 A', () => {
    render(<Scene ir={circuit(200)} />);
    expect(screen.getByText('5.00 mA')).toBeInTheDocument();
  });

  it('keeps amps for an everyday current', () => {
    render(<Scene ir={circuit(2)} />);
    expect(screen.getByText('0.50 A')).toBeInTheDocument();
  });
});
