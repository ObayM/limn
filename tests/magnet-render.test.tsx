import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, it, expect } from 'vitest';
import { compile } from '@/engine/lang';
import { Scene } from '@/engine';
import { arrowLength } from '@/engine/renderers/svg/magnet/Probe';

const ALL = `scene magnet {
  x: [-12, 12]
  y: [-8, 8]
  unit: cm
  param px = 8 { range: [-11, 11], step: 0.1 }
  choice way = "out" { options: ["in", "out"] }
  wire W1 = (-4, 0) { I: 2, flow: way, label: "2 A" }
  wire W2 = (4, 0) { I: 3, flow: out }
  wire L = (-8, 6) -> (8, 6) { I: 4, label: "L" }
  field earth { B: 2e-5, dir: 90, region: (-12, -8) -> (-6, -3) }
  field page { B: 1e-5, dir: in, region: (6, -8) -> (12, -3) }
  magnet M = (-3, -5) -> (3, -5)
  probe P = (px, 0) { compass, arrow, label: "B = \${sci(B_P, 2)} T" }
}`;

const html = (src: string) =>
  renderToStaticMarkup(React.createElement(Scene, { ir: compile(src) }));

describe('a magnet scene drawn on the server', () => {
  const out = html(ALL);

  it('draws every object under its own id, and field lines for the wires and the magnet', () => {
    for (const id of [
      'W1',
      'W2',
      'L',
      'earth',
      'page',
      'M',
      'P',
      'W1_lines',
      'W2_lines',
      'M_lines',
    ])
      expect(out).toContain(`data-obj="${id}"`);
  });

  it('draws field lines the label placer can steer round, with arrow heads', () => {
    expect(out.match(/data-curve/g)?.length).toBeGreaterThan(16);
    expect(out).toContain('field lines of W1');
  });

  it('says what each source is for a screen reader', () => {
    expect(out).toContain('wire W1, current 2 A out of the page');
    expect(out).toContain('wire L in the page, current 4 A');
    expect(out).toContain('bar magnet M, north pole at the first end');
    expect(out).toContain('uniform field earth, 90 degrees');
    expect(out).toContain('uniform field page, into the page');
  });

  it('uses the field colour for lines and the current colour for wires', () => {
    expect(out).toContain('var(--scene-field)');
    expect(out).toContain('var(--scene-current)');
  });

  it('writes the probe label with its reading', () => {
    expect(out).toMatch(/B = [\d.]+ × 10⁻[⁰-⁹]+ T/);
  });

  it('turns a wire into a cross when its current goes into the page', () => {
    expect(out).toContain('current 2 A out of the page');
    const into = html(ALL.replace('choice way = "out"', 'choice way = "in"'));
    expect(into).toContain('wire W1, current 2 A into the page');
  });

  it('leaves no non-finite number in the markup', () => {
    expect(out).not.toMatch(/NaN|Infinity/);
  });
});

describe('a probe at the neutral point', () => {
  const NEUTRAL = (px: number) => `scene magnet {
  x: [-5, 25]
  y: [-8, 8]
  wire W1 = (0, 0) { I: 2, flow: out }
  wire W2 = (20, 0) { I: 3, flow: out }
  probe P = (${px}, 0) { compass, arrow }
}`;

  it('shows an arrow and a needle off it, and neither a tip nor a heading on it', () => {
    expect(html(NEUTRAL(5))).not.toContain('the field is zero here');
    const at = html(NEUTRAL(8));
    expect(at).toContain('probe P, the field is zero here');
    expect(at.match(/<polygon/g)?.length ?? 0).toBeLessThan(
      html(NEUTRAL(5)).match(/<polygon/g)!.length
    );
  });

  it('makes the arrow longer for a stronger field, on a log scale, and clamps it', () => {
    expect(arrowLength(1e-7)).toBeLessThan(arrowLength(1e-5));
    expect(arrowLength(1e-5)).toBeLessThan(arrowLength(1e-3));
    expect(arrowLength(1e-3) - arrowLength(1e-5)).toBeCloseTo(
      arrowLength(1e-5) - arrowLength(1e-7),
      9
    );
    expect(arrowLength(1e-30)).toBe(10);
    expect(arrowLength(1e5)).toBe(60);
  });
});
