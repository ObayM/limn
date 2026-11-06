import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, it, expect } from 'vitest';
import { compile } from '@/engine/lang';
import { Scene } from '@/engine';

const space3 = (body: string) =>
  `scene space3 {\n  x: [-4, 4]\n  y: [-4, 4]\n  z: [-4, 4]\n  param k = 1 { range: [0, 4] }\n  ${body}\n}`;
const numberline = (body: string) =>
  `scene numberline {\n  x: [0, 10]\n  param k = 1 { range: [0, 10] }\n  ${body}\n}`;
const render = (src: string) => renderToStaticMarkup(<Scene ir={compile(src)} />);
const attrs = (tag: string, name: string) =>
  [...tag.matchAll(new RegExp(` ${name}="(-?[\\d.]+)"`, 'g'))].map((m) => Number(m[1]));
const group = (out: string, id: string) =>
  out.match(new RegExp(`<g[^>]*data-obj="${id}"[^>]*>.*?</g>`))![0];

describe('draw: in a space3 scene', () => {
  const seg = (extra = '') => `segment3 s = (-2, -1, 0) -> (2, 1, 2) { ${extra} }`;

  it('draws a segment3 on from its start', () => {
    const full = group(render(space3(seg('draw: 1'))), 's').match(/<line[^>]*>/)![0];
    const half = group(render(space3(seg('draw: 0.5'))), 's').match(/<line[^>]*>/)![0];
    const [x1, y1, x2, y2] = ['x1', 'y1', 'x2', 'y2'].map((n) => attrs(full, n)[0]);
    expect(attrs(half, 'x1')[0]).toBe(x1);
    expect(attrs(half, 'y1')[0]).toBe(y1);
    expect(attrs(half, 'x2')[0]).toBeCloseTo((x1 + x2) / 2, 1);
    expect(attrs(half, 'y2')[0]).toBeCloseTo((y1 + y2) / 2, 1);
  });

  it('moves the arrowhead with the end of a segment3', () => {
    const full = group(render(space3(seg('arrow, draw: 1'))), 's');
    const half = group(render(space3(seg('arrow, draw: 0.5'))), 's');
    const tip = (g: string) =>
      g
        .match(/<polygon points="([\d.-]+),([\d.-]+)/)!
        .slice(1)
        .map(Number);
    const [fx, fy] = tip(full);
    const [x1, y1] = [attrs(full, 'x1')[0], attrs(full, 'y1')[0]];
    expect(tip(half)[0]).toBeCloseTo((x1 + fx) / 2, 1);
    expect(tip(half)[1]).toBeCloseTo((y1 + fy) / 2, 1);
  });

  it('hides a segment3 at 0 and draws all of it at 1 as it does with no draw', () => {
    expect(render(space3(seg('draw: 0')))).not.toContain('data-obj="s"');
    expect(render(space3(seg('draw: 1')))).toBe(render(space3(seg())));
  });

  const POLY = 'polygon3 g = [(-2, -2, 0), (2, -2, 0), (2, 2, 0), (-2, 2, 0)] { color: primary';

  it('draws a polygon3 along its edge', () => {
    const half = group(render(space3(`${POLY}, draw: 0.5 }`)), 'g');
    expect(half).toContain('<polyline');
    expect(half).not.toContain('<polygon');
    const full = group(render(space3(`${POLY}, draw: 1 }`)), 'g');
    expect(full).toContain('<polygon');
    expect(full).not.toContain('<polyline');
    expect(full).toBe(group(render(space3(`${POLY} }`)), 'g'));
    expect(render(space3(`${POLY}, draw: 0 }`))).not.toContain('data-obj="g"');
  });

  it('draws a point3 ghost at each value of the param', () => {
    const out = render(space3('point3 P = (k, 0, 0) { ghost: { k: [1, 2, 3] } }'));
    expect(out.match(/data-ghost/g)).toHaveLength(3);
    const cxs = [...out.matchAll(/<g[^>]*data-ghost[^>]*>.*?<circle[^>]* cx="(-?[\d.]+)"/g)].map(
      (m) => Number(m[1])
    );
    expect(new Set(cxs).size).toBe(3);
    expect(out).toContain('opacity="0.28"');
    expect(out.indexOf('data-ghost')).toBeLessThan(out.indexOf('data-obj="P"'));
  });

  it('keeps refusing draw and ghost on the rest of the 3d objects', () => {
    const refused = (stmt: string, prop: string) =>
      expect(() => compile(space3(stmt))).toThrow(
        new RegExp(`${prop}: isn't supported in a space3 scene yet, only in a plane`)
      );
    refused('point3 P = (1, 1, 1) { draw: 0.5 }', 'draw');
    refused('label3 L at (1, 1, 1) = "a" { draw: 0.5 }', 'draw');
    refused('plane3 p { normal: (0, 0, 1), through: (0, 0, 0), draw: 0.5 }', 'draw');
    refused('segment3 s = (0, 0, 0) -> (1, 1, 1) { ghost: { k: [1, 2] } }', 'ghost');
    refused('polygon3 g = [(0, 0, 0), (1, 0, 0), (0, 1, 0)] { ghost: { k: [1, 2] } }', 'ghost');
    refused('label3 L at (1, 1, 1) = "a" { ghost: { k: [1, 2] } }', 'ghost');
  });
});

describe('draw: and ghost: on a numberline', () => {
  it('fades a point in with draw', () => {
    expect(render(numberline('point p = (5, 0) { draw: 0.5 }'))).toMatch(
      /data-obj="p"[^>]* opacity="0.5"/
    );
  });

  it('hides a point at 0 and draws it as usual at 1', () => {
    expect(render(numberline('point p = (5, 0) { draw: 0 }'))).not.toContain('data-obj="p"');
    expect(render(numberline('point p = (5, 0) { draw: 1 }'))).toBe(
      render(numberline('point p = (5, 0)'))
    );
  });

  it('draws a ghost point at each value of the param', () => {
    const out = render(numberline('point p = (k, 0) { ghost: { k: [2, 4, 6] } }'));
    expect(out.match(/data-ghost/g)).toHaveLength(3);
    const xs = [...out.matchAll(/<g[^>]*data-ghost[^>]*>.*?<circle[^>]* cx="(-?[\d.]+)"/g)].map(
      (m) => Number(m[1])
    );
    expect(xs[1] - xs[0]).toBeCloseTo(xs[2] - xs[1], 1);
    expect(xs[0]).toBeLessThan(xs[1]);
    expect(out.indexOf('data-ghost')).toBeLessThan(out.indexOf('data-obj="p"'));
  });

  it('keeps refusing them on a label', () => {
    expect(() => compile(numberline('label l at (5, 0) = "a" { draw: 0.5 }'))).toThrow(
      /draw: isn't supported in a numberline scene yet/
    );
    expect(() => compile(numberline('label l at (5, 0) = "a" { ghost: { k: [1, 2] } }'))).toThrow(
      /ghost: isn't supported in a numberline scene yet/
    );
  });
});
