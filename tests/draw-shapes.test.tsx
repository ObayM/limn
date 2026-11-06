import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, it, expect } from 'vitest';
import { compile } from '@/engine/lang';
import { Scene } from '@/engine';

const render = (stmt: string, draw?: number) => {
  const open = stmt.endsWith('}') ? stmt.slice(0, -1).trimEnd() + ',' : `${stmt} {`;
  const body = draw === undefined ? stmt : `${open} draw: ${draw} }`;
  return renderToStaticMarkup(
    <Scene ir={compile(`scene plane {\n  x: [-4, 4]\n  y: [-4, 4]\n  ${body}\n}`)} />
  );
};
const shape = (out: string, id: string) =>
  out.match(new RegExp(`<g[^>]*data-obj="${id}"[^>]*>.*?</g>`))![0];
const nums = (s: string) => (s.match(/-?\d+(?:\.\d+)?/g) ?? []).map(Number);

const RECT = 'rect r = (-2, -1) { w: 4, h: 2 }';
const CIRCLE = 'circle c = (0, 0) { r: 2 }';
const ARC = 'arc a = (0, 0) { r: 2, from: 0, to: 90 }';

describe('draw: on a rect', () => {
  it('draws the stroke from the top-left corner and scales the fill', () => {
    const out = shape(render(RECT, 0.5), 'r');
    const fill = out.match(/<polygon[^>]*>/)![0];
    expect(fill).toContain('fill-opacity="0.075"');
    expect(fill).toContain('stroke="none"');
    const pts = nums(out.match(/<polyline[^>]*points="([^"]*)"/)![1]);
    const [x0, y0] = pts;
    const top = nums(fill.match(/points="([^"]*)"/)![1]);
    expect([x0, y0]).toEqual([top[0], top[1]]);
    expect(pts.length).toBe(2 * 3);
  });

  it('draws the whole thing at 1, as it does with no draw', () => {
    expect(shape(render(RECT, 1), 'r')).toBe(shape(render(RECT), 'r'));
  });

  it('hides at 0', () => {
    expect(render(RECT, 0)).not.toContain('data-obj="r"');
  });

  it('draws a rotated rect the same way', () => {
    const out = shape(render('rect r = (-1, -1) { w: 2, h: 2, rotate: 30 }', 0.5), 'r');
    expect(out).toContain('<polyline');
    expect(out).toContain('fill-opacity="0.075"');
    expect(out).not.toContain('NaN');
  });
});

describe('draw: on a circle', () => {
  it('sweeps the stroke on counter-clockwise from angle 0 and scales the fill', () => {
    const out = shape(render(CIRCLE, 0.25), 'c');
    expect(out).toContain('fill-opacity="0.0375"');
    const [, d] = out.match(/<path[^>]* d="([^"]*)"/)!;
    const [sx, sy, rx, ry, , large, sweep, ex, ey] = nums(d);
    expect(large).toBe(0);
    expect(sweep).toBe(0);
    expect(ex).toBeCloseTo(sx - rx, 0);
    expect(ey).toBeCloseTo(sy - ry, 0);
  });

  it('turns to the large arc past half', () => {
    expect(nums(shape(render(CIRCLE, 0.75), 'c').match(/<path[^>]* d="([^"]*)"/)![1])[5]).toBe(1);
  });

  it('draws the whole ellipse at 1, as it does with no draw', () => {
    expect(shape(render(CIRCLE, 1), 'c')).toBe(shape(render(CIRCLE), 'c'));
    expect(shape(render(CIRCLE), 'c')).toContain('<ellipse');
  });

  it('hides at 0', () => {
    expect(render(CIRCLE, 0)).not.toContain('data-obj="c"');
  });
});

describe('draw: on an arc', () => {
  it('sweeps from its start angle', () => {
    const half = nums(shape(render(ARC, 0.5), 'a').match(/ d="([^"]*)"/)![1]);
    const full = nums(shape(render(ARC, 1), 'a').match(/ d="([^"]*)"/)![1]);
    expect(half.slice(0, 2)).toEqual(full.slice(0, 2));
    const [sx, sy] = full;
    const r = full[2];
    const [hx, hy] = [half[half.length - 2], half[half.length - 1]];
    expect(hx - (sx - r)).toBeCloseTo(r * Math.cos(Math.PI / 4), 0);
    expect(sy - hy).toBeCloseTo(r * Math.sin(Math.PI / 4), 0);
  });

  it('draws the whole arc at 1, as it does with no draw', () => {
    expect(shape(render(ARC, 1), 'a')).toBe(shape(render(ARC), 'a'));
  });

  it('keeps its dash while it draws', () => {
    const out = render('arc a = (0, 0) { r: 2, from: 0, to: 90, style: dashed }', 0.5);
    expect(shape(out, 'a')).toContain('stroke-dasharray');
  });
});

describe('draw: on a point, a label and an image', () => {
  const POINT = 'point p = (1, 1)';
  const LABEL = 'label l at (1, 1) = "hi"';
  const IMAGE = 'image im = (0, 0) { w: 1, h: 1, src: "/x.png", alt: "a picture" }';

  for (const [name, stmt, id] of [
    ['point', POINT, 'p'],
    ['label', LABEL, 'l'],
    ['image', IMAGE, 'im'],
  ]) {
    it(`fades a ${name} in`, () => {
      expect(render(stmt, 0.5)).toMatch(new RegExp(`data-obj="${id}"[^>]* opacity="0.5"`));
    });

    it(`draws a ${name} as it does with no draw at 1`, () => {
      expect(render(stmt, 1)).toBe(render(stmt));
    });

    it(`hides a ${name} at 0`, () => {
      expect(render(stmt, 0)).not.toContain(`data-obj="${id}"`);
    });
  }

  it('multiplies draw into alpha', () => {
    expect(render('point p = (1, 1) { alpha: 0.5 }', 0.5)).toMatch(
      /data-obj="p"[^>]* opacity="0.25"/
    );
  });
});
