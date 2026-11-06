import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, it, expect } from 'vitest';
import { compile } from '@/engine/lang';
import { Scene } from '@/engine';
import {
  placeLabels,
  dodgeCurves,
  polylines,
  type Box,
  type Pt,
} from '@/engine/renderers/svg/labelLayout';

const box = (x: number, y: number, w = 60, h = 20): Box => ({ x, y, w, h });
const across = (y: number): Pt[] => [
  [0, y],
  [400, y],
];

describe('label placement', () => {
  it('leaves labels that fit and do not touch where they were written', () => {
    expect(placeLabels([box(10, 10), box(10, 40), box(200, 10)], 400, 300)).toEqual([
      [0, 0],
      [0, 0],
      [0, 0],
    ]);
  });

  it('pulls a label that runs off an edge back inside', () => {
    expect(placeLabels([box(370, 10)], 400, 300)).toEqual([[-33, 0]]);
    expect(placeLabels([box(-12, 10)], 400, 300)).toEqual([[15, 0]]);
    expect(placeLabels([box(10, 290)], 400, 300)).toEqual([[0, -13]]);
    expect(placeLabels([box(10, -8)], 400, 300)).toEqual([[0, 11]]);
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

  it('separates tall tex boxes stacked tighter than their ink', () => {
    expect(placeLabels([box(10, 10, 70, 24), box(10, 27, 70, 24)], 400, 300)).toEqual([
      [0, 0],
      [0, 7],
    ]);
  });

  it('ignores two labels that only brush sideways', () => {
    expect(placeLabels([box(10, 100), box(67, 100)], 400, 300)[1]).toEqual([0, 0]);
  });
});

describe('labels and curves', () => {
  it('leaves a label that clears every curve where it is', () => {
    expect(dodgeCurves([box(50, 60, 30, 16)], [across(100)], 400, 300)).toEqual([[0, 0]]);
  });

  it('moves a label sitting on a curve to the nearest spot off it, up first', () => {
    expect(dodgeCurves([box(50, 92, 30, 16)], [across(100)], 400, 300)).toEqual([[0, -12]]);
  });

  it('steps sideways off a steep curve rather than climbing it', () => {
    const steep: Pt[] = [
      [65, 0],
      [65, 300],
    ];
    const [[dx, dy]] = dodgeCurves([box(50, 100, 30, 16)], [steep], 400, 300);
    expect(dy).toBe(0);
    expect(Math.abs(dx)).toBeLessThanOrEqual(20);
  });

  it('goes the other way when up would leave the frame', () => {
    expect(dodgeCurves([box(50, 14, 30, 16)], [across(20)], 400, 300)).toEqual([[0, 12]]);
  });

  it('never lands a label on another label', () => {
    const moves = dodgeCurves([box(50, 74, 30, 16), box(50, 92, 30, 16)], [across(100)], 400, 300);
    expect(moves).toEqual([
      [0, 0],
      [0, 12],
    ]);
  });

  it('leaves a label hemmed in by curves where the author put it', () => {
    const lines = [52, 64, 76, 88, 100, 112, 124, 136, 148].map(across);
    expect(dodgeCurves([box(50, 92, 30, 16)], lines, 400, 300)).toEqual([[0, 0]]);
  });

  it('dodges after the labels are kept apart', () => {
    const moves = placeLabels([box(50, 40, 30, 16), box(50, 92, 30, 16)], 400, 300, [across(100)]);
    expect(moves).toEqual([
      [0, 0],
      [0, -12],
    ]);
  });

  it('keeps the spot a label already moved to while it is still clear', () => {
    const label = [box(50, 92, 30, 16)];
    expect(dodgeCurves(label, [across(100)], 400, 300, [[0, 12]])).toEqual([[0, 12]]);
    expect(placeLabels(label, 400, 300, [across(100)], [[0, 12]])).toEqual([[0, 12]]);
  });

  it('picks again once the kept spot is on a curve or another label', () => {
    expect(dodgeCurves([box(50, 92, 30, 16)], [across(100)], 400, 300, [[0, 4]])).toEqual([
      [0, -12],
    ]);
    const below = [box(50, 106, 30, 16), box(50, 92, 30, 16)];
    expect(dodgeCurves(below, [across(100)], 400, 300, [undefined, [0, 12]])).toEqual([
      [0, 0],
      [0, -12],
    ]);
  });

  it('goes home once the spot it was written at is clear again', () => {
    expect(dodgeCurves([box(50, 60, 30, 16)], [across(100)], 400, 300, [[0, 12]])).toEqual([
      [0, 0],
    ]);
  });

  it('slides a curve label back along its own curve when the end is crowded', () => {
    const band = [8, 20, 32, 44, 56, 68].map(across);
    const own = Array.from({ length: 51 }, (_, n): Pt => [240, 300 - 6 * n]);
    const label = [box(250, 12, 30, 16)];
    expect(dodgeCurves(label, [...band, own], 400, 300)).toEqual([[0, 0]]);
    expect(dodgeCurves(label, [...band, own], 400, 300, [], [own])).toEqual([[-4, 66]]);
  });

  it('reads the polylines out of a drawn curve, a new one at every pen lift', () => {
    expect(polylines(' M 1.00 2.50 L 3.00 -4.25 L 5 6 M 7.00 8.00 L 9.00 10.00')).toEqual([
      [
        [1, 2.5],
        [3, -4.25],
        [5, 6],
      ],
      [
        [7, 8],
        [9, 10],
      ],
    ]);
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

describe('a circuit part label', () => {
  it('takes part in the layout pass like any other label', () => {
    const ir = compile(
      'scene circuit {\n  x: [-1, 9]\n  y: [-1, 5]\n  battery B = (0, 0) -> (0, 4) { emf: 12 }\n  resistor R1 = (0, 4) -> (4, 4) { ohm: 6, label: "6 Ω" }\n  wire (4, 4) -> (4, 0)\n  wire (4, 0) -> (0, 0)\n}'
    );
    const markup = renderToStaticMarkup(React.createElement(Scene, { ir }));
    expect(markup).toMatch(/<text data-label[^>]*>6 Ω/);
  });
});
