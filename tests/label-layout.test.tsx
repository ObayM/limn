import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, it, expect } from 'vitest';
import { compile } from '@/engine/lang';
import { Scene } from '@/engine';
import { placeLabels, type Box } from '@/engine/renderers/svg/labelLayout';

const box = (x: number, y: number, w = 60, h = 20): Box => ({ x, y, w, h });

describe('label placement', () => {
  it('leaves labels that fit and do not touch where they were written', () => {
    expect(placeLabels([box(10, 10), box(10, 40), box(200, 10)], 400, 300)).toEqual([
      [0, 0],
      [0, 0],
      [0, 0],
    ]);
  });

  it('pulls a label that runs off an edge back inside', () => {
    expect(placeLabels([box(370, 10)], 400, 300)).toEqual([[-30, 0]]);
    expect(placeLabels([box(-12, 10)], 400, 300)).toEqual([[12, 0]]);
    expect(placeLabels([box(10, 290)], 400, 300)).toEqual([[0, -10]]);
    expect(placeLabels([box(10, -8)], 400, 300)).toEqual([[0, 8]]);
  });

  it('starts a label wider than the frame at its left edge', () => {
    expect(placeLabels([box(40, 10, 500)], 400, 300)).toEqual([[-40, 0]]);
  });

  it('moves the later of two overlapping labels, by the shorter way', () => {
    const [first, second] = placeLabels([box(10, 100), box(30, 110)], 400, 300);
    expect(first).toEqual([0, 0]);
    expect(second).toEqual([0, 10]);
    const [, above] = placeLabels([box(10, 100), box(30, 92)], 400, 300);
    expect(above).toEqual([0, -12]);
  });

  it('goes the other way when the shorter one leaves the frame', () => {
    const [, second] = placeLabels([box(10, 275), box(30, 280)], 400, 300);
    expect(second[1]).toBeLessThan(0);
    expect(280 + second[1] + 20).toBeLessThanOrEqual(275);
  });

  it('keeps going until a third label is clear of the first two', () => {
    const moves = placeLabels([box(10, 100), box(10, 124), box(10, 110)], 400, 300);
    const ys = [100, 124, 110].map((y, i) => y + moves[i][1]);
    const sorted = [...ys].sort((a, b) => a - b);
    expect(sorted[1] - sorted[0]).toBeGreaterThanOrEqual(20);
    expect(sorted[2] - sorted[1]).toBeGreaterThanOrEqual(20);
  });

  it('lets labels that only touch stay', () => {
    expect(placeLabels([box(10, 100), box(10, 120)], 400, 300)[1]).toEqual([0, 0]);
  });

  it('leaves lines the author stacked with normal leading alone', () => {
    const lines = [box(10, 20, 180, 19), box(10, 36, 200, 19), box(10, 52, 160, 19)];
    expect(placeLabels(lines, 400, 300)).toEqual([
      [0, 0],
      [0, 0],
      [0, 0],
    ]);
  });

  it('ignores two labels that only brush sideways', () => {
    expect(placeLabels([box(10, 100), box(67, 100)], 400, 300)[1]).toEqual([0, 0]);
  });
});

describe('a label on a scene', () => {
  const html = (body: string) =>
    renderToStaticMarkup(
      <Scene ir={compile(`scene plane {\n  x: [0, 10]\n  y: [0, 10]\n${body}\n}`)} />
    );

  it('is plain text with no outline behind it', () => {
    const markup = html('  label at (5, 5) = "hello" { anchor: middle }');
    const text = /<text[^>]*data-label[^>]*>/.exec(markup)![0];
    expect(text).toContain('text-anchor="middle"');
    expect(text).not.toContain('stroke');
  });

  it('centres a tex label on its point without guessing its width', () => {
    const at = (anchor: string) => {
      const markup = html(`  label at (5, 5) = "x^2 + 1" { tex, anchor: ${anchor} }`);
      const fo = /<foreignObject[^>]*>/.exec(markup)![0];
      return {
        x: Number(/ x="(-?[\d.]+)"/.exec(fo)![1]),
        w: Number(/ width="([\d.]+)"/.exec(fo)![1]),
        markup,
      };
    };
    const start = at('start');
    const middle = at('middle');
    const end = at('end');
    expect(middle.x + middle.w / 2).toBeCloseTo(start.x, 3);
    expect(end.x + end.w).toBeCloseTo(start.x, 3);
    expect(middle.markup).toContain('text-align:center');
    expect(middle.markup).not.toContain('background');
  });

  it('draws a point with no ring in the ground colour, unless it is open', () => {
    const circle = (markup: string) => markup.match(/<circle[^>]*>/g)!.pop()!;
    expect(circle(html('  point p = (5, 5) { label: "P" }'))).not.toContain('stroke');
    const open = circle(html('  point p = (5, 5) { open }'));
    expect(open).toContain('fill="var(--color-card)"');
    expect(open).toContain('stroke=');
  });
});
