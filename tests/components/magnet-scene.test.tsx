import React from 'react';
import { describe, it, expect } from 'vitest';
import { render, fireEvent, screen } from '@testing-library/react';
import { compile } from '@/engine/lang';
import { Scene } from '@/engine';

const ir = () =>
  compile(`scene magnet {
  x: [-5, 25]
  y: [-8, 8]
  unit: cm
  param i = 3 { range: [0, 6], step: 1 }
  param px = 5 { range: [-4, 24], step: 0.1 }
  choice way = "out" { options: ["in", "out"] }
  wire W1 = (0, 0) { I: 2, flow: way }
  wire W2 = (20, 0) { I: i, flow: out, label: "\${i} A" }
  probe P = (px, 0) { compass, arrow, label: "B = \${sci(B_P, 2)} T" }
  slider i { label: "current" }
  slider px { label: "probe" }
  picker way { label: "wire 1" }
}`);

const label = () => screen.getByText(/^B = /).textContent;
const slider = (name: string) => screen.getByLabelText(name);

describe('a magnet scene in the browser', () => {
  it('moves the probe reading when the probe slider moves', () => {
    render(<Scene ir={ir()} />);
    const before = label();
    fireEvent.change(slider('probe'), { target: { value: '12' } });
    expect(label()).not.toBe(before);
  });

  it('walks the probe onto the neutral point, where the needle rests', () => {
    render(<Scene ir={ir()} />);
    expect(screen.queryByLabelText(/the field is zero here/)).toBeNull();
    fireEvent.change(slider('probe'), { target: { value: '8' } });
    expect(screen.getByLabelText('probe P, the field is zero here')).toBeTruthy();
    expect(label()).toBe('B = 0 T');
  });

  it('moves the neutral point when a current changes', () => {
    render(<Scene ir={ir()} />);
    fireEvent.change(slider('probe'), { target: { value: '8' } });
    fireEvent.change(slider('current'), { target: { value: '4' } });
    expect(screen.queryByLabelText(/the field is zero here/)).toBeNull();
    expect(screen.getByText('4 A')).toBeTruthy();
  });

  it('flips a wire from out of the page to into it with the picker', () => {
    render(<Scene ir={ir()} />);
    expect(screen.getByLabelText('wire W1, current 2 A out of the page')).toBeTruthy();
    fireEvent.click(screen.getByRole('radio', { name: 'in' }));
    expect(screen.getByLabelText('wire W1, current 2 A into the page')).toBeTruthy();
  });
});
