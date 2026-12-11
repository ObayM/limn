import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, it, expect } from 'vitest';
import { compile } from '@/engine/lang';
import { Scene } from '@/engine';

const plane = (body: string) => compile(`scene plane {\n${body}\n}`) as any;
const POPULATION = plane(
  '  x: [0, 10]\n  y: [0, 20000]\n  xlabel: "hours"\n  ylabel: "bacteria"\n  plot n = [(0, 500), (5, 6000), (10, 19000)]'
);
const numbers = (ir: unknown) =>
  [...renderToStaticMarkup(<Scene ir={ir as never} />).matchAll(/>(-?[\d.]+)<\/text>/g)].map(
    (m) => m[1]
  );

describe('charts', () => {
  it('are marked by xlabel, ylabel, plot, band or bars', () => {
    expect(plane('  x: [0, 10]\n  y: [0, 10]\n  xlabel: "t"').space.chart).toBe(true);
    expect(plane('  x: [0, 10]\n  y: [0, 10]\n  ylabel: "rate"').space.chart).toBe(true);
    expect(plane('  x: [0, 10]\n  y: [0, 10]\n  plot p = [(0, 1), (2, 3)]').space.chart).toBe(true);
    expect(plane('  x: [0, 10]\n  y: [0, 10]\n  band b { y: [1, 2] }').space.chart).toBe(true);
    expect(plane('  bars b { "A": 1, "B": 2 }').space.chart).toBe(true);
  });

  it('leave a graph with named axes as it was', () => {
    const graph = plane('  x: [0, 8] { name: "V", unit: "V" }\n  y: [0, 4] { name: "I" }\n  grid');
    expect(graph.space.chart).toBeUndefined();
    expect(
      compile('scene numberline {\n  x: [0, 10]\n  xlabel: "days"\n}').space.chart
    ).toBeUndefined();
  });

  it('number their axes without grid, from zero', () => {
    expect(numbers(POPULATION)).toEqual(
      expect.arrayContaining(['0', '5000', '10000', '20000', '2', '10'])
    );
    expect(numbers(plane('  x: [0, 8] { name: "V" }\n  y: [0, 4]'))).toEqual([]);
  });
});
