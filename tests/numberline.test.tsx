import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, it, expect } from 'vitest';
import { compile } from '@/engine/lang';
import { Scene } from '@/engine';

const html = (body = '') =>
  renderToStaticMarkup(<Scene ir={compile(`scene numberline {\n  x: [0, 10]\n${body}}`)} />);
const attr = (markup: string, tag: string, name: string) =>
  [...markup.matchAll(new RegExp(`<${tag}[^>]* ${name}="([\\d.]+)"`, 'g'))].map((m) =>
    Number(m[1])
  );

describe('a numberline', () => {
  it('keeps its end tick labels clear of the edges', () => {
    const labels = attr(html(), 'text', 'x');
    expect(labels.length).toBeGreaterThan(2);
    expect(Math.min(...labels)).toBeGreaterThanOrEqual(20);
    expect(Math.max(...labels)).toBeLessThanOrEqual(620);
  });

  it('draws a point on the tick of its value', () => {
    const markup = html('  point p = (10, 0)\n');
    expect(attr(markup, 'circle', 'cx')).toContain(Math.max(...attr(markup, 'text', 'x')));
  });

  it('fades a point with alpha: rather than dropping it below a half', () => {
    const markup = html('  point p = (5, 0) { alpha: 0.3 }\n');
    expect(markup).toContain('data-obj="p"');
    expect(markup).toContain('opacity="0.3"');
  });
});

describe('a numberline that draws more than points', () => {
  const nl = (body: string) =>
    `scene numberline {\n  x: [-5, 5]\n  param k = 1 { range: [0, 3] }\n${body}\n}`;
  const out = (body: string) => renderToStaticMarkup(<Scene ir={compile(nl(body))} />);
  const group = (markup: string, id: string) =>
    markup.match(new RegExp(`<g[^>]*data-obj="${id}"[^>]*>.*?</g>`))![0];
  const X = (x: number) => 24 + ((x + 5) / 10) * 592;

  it('draws a line as a thick band between its two x values', () => {
    const g = group(out('  line seg = (-2, 0) -> (3, 7) { color: accent }'), 'seg');
    const [x1, x2, y1, y2] = ['x1', 'x2', 'y1', 'y2'].map((n) => attr(g, 'line', n)[0]);
    expect(x1).toBeCloseTo(X(-2), 1);
    expect(x2).toBeCloseTo(X(3), 1);
    expect(y1).toBe(60);
    expect(y2).toBe(60);
    expect(attr(g, 'line', 'stroke-width')[0]).toBeGreaterThan(2);
    expect(g).toContain('var(--scene-accent)');
  });

  it('follows a param in a band', () => {
    const g = group(out('  line seg = (-2, 0) -> (k, 0)'), 'seg');
    expect(attr(g, 'line', 'x2')[0]).toBeCloseTo(X(1), 1);
  });

  it('marks an interval with a line and two points, one of them open', () => {
    const markup = out(
      '  line seg = (-2, 0) -> (3, 0)\n  point a = (-2, 0) { open }\n  point b = (3, 0)'
    );
    expect(group(markup, 'a')).toContain('fill="var(--color-card)"');
    expect(group(markup, 'a')).toContain('stroke-width="2.5"');
    expect(group(markup, 'b')).not.toContain('fill="var(--color-card)"');
  });

  it('runs a ray to the edge with an arrowhead where the line leaves the axis', () => {
    const g = group(out('  line r = (1, 0) -> (99, 0)'), 'r');
    expect(g).toContain('<polygon');
    expect(Math.max(...attr(g, 'line', 'x2'))).toBeLessThan(640);
    expect(g.match(/<polygon points="(\d+)/)![1]).toBe('640');
    expect(g).not.toContain('NaN');
  });

  it('puts no arrowhead on a band that stays inside the axis', () => {
    expect(group(out('  line seg = (-2, 0) -> (3, 0)'), 'seg')).not.toContain('<polygon');
  });

  it('draws a vector as a jump: an arc above the axis ending in an arrowhead at x2', () => {
    const g = group(out('  vector j = (-1, 0) -> (2, 0) { color: primary }'), 'j');
    expect(g).toContain('<path');
    const ys = (g.match(/ d="([^"]*)"/)![1].match(/-?\d+(\.\d+)?/g) ?? [])
      .map(Number)
      .filter((_, i) => i % 2 === 1);
    expect(Math.min(...ys)).toBeLessThan(54);
    expect(Math.max(...ys)).toBeLessThanOrEqual(60);
    const tip = g.match(/<polygon points="([\d.]+),([\d.]+)/)!;
    expect(Number(tip[1])).toBeCloseTo(X(2), 1);
  });

  it('draws a backwards jump with its arrowhead at the left end', () => {
    const g = group(out('  vector j = (3, 0) -> (-1, 0)'), 'j');
    expect(Number(g.match(/<polygon points="([\d.]+),/)![1])).toBeCloseTo(X(-1), 1);
  });

  it('draws a brace above the axis over its two x values, with its label', () => {
    const g = group(out('  brace b = (-2, 0) -> (3, 0) { label: "5" }'), 'b');
    const d = g.match(/ d="([^"]*)"/)![1];
    const nums = (d.match(/-?\d+(\.\d+)?/g) ?? []).map(Number);
    const xs = nums.filter((_, i) => i % 2 === 0);
    const ys = nums.filter((_, i) => i % 2 === 1);
    expect(Math.min(...xs)).toBeCloseTo(X(-2), 0);
    expect(Math.max(...xs)).toBeCloseTo(X(3), 0);
    expect(Math.max(...ys)).toBeLessThan(60);
    expect(g).toContain('>5</text>');
  });

  it('refuses a line made from a slope, which has no end on a numberline', () => {
    expect(() => compile(nl('  point p = (1, 0)\n  line l { through: p, slope: 1 }'))).toThrow(
      /line on a numberline/
    );
  });

  it('still refuses the objects it does not draw', () => {
    for (const stmt of [
      'curve f = x^2',
      'rect r = (0, 0) { w: 1, h: 1 }',
      'circle c = (0, 0) { r: 1 }',
      'polygon g = [(0, 0), (1, 0), (0, 1)]',
      'area a = x^2 { from: 0, to: 1 }',
      'arc a = (0, 0) { r: 1, from: 0, to: 90 }',
      'dimension d = (0, 0) -> (1, 0) { label: "1" }',
      'slope s = (0, 0) -> (1, 1)',
      'highlight h = (0, 0) -> (1, 1)',
      'angle q = [(1, 0), (0, 0), (0, 1)]',
    ])
      expect(() => compile(nl(`  ${stmt}`)), stmt).toThrow(/scene, not a numberline/);
  });

  it('refuses draw: and ghost: on a band and a jump', () => {
    for (const stmt of [
      'line l = (0, 0) -> (1, 0) { draw: 0.5 }',
      'vector v = (0, 0) -> (1, 0) { ghost: { k: [1, 2] } }',
    ])
      expect(() => compile(nl(`  ${stmt}`)), stmt).toThrow(/isn't supported in a numberline scene/);
  });
});
