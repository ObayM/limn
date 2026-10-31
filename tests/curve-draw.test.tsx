import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, it, expect } from 'vitest';
import { compile } from '@/engine/lang';
import { Scene } from '@/engine';

const html = (curve: string) =>
  renderToStaticMarkup(
    React.createElement(Scene, {
      ir: compile(`scene plane {\n  x: [-3, 3]\n  y: [-3, 3]\n  ${curve}\n}`),
    })
  );

describe('a curve that draws on', () => {
  it('carries the animation class and a unit path length', () => {
    const out = html('curve f = x^2 { color: primary, draw: auto }');
    expect(out).toMatch(/<path[^>]*data-curve[^>]*class="curve-draw"[^>]*pathLength="1"/);
  });

  it('is plain without the flag', () => {
    const out = html('curve f = x^2 { color: primary }');
    expect(out).not.toContain('curve-draw');
    expect(out).not.toContain('pathLength');
  });

  it('draws a piecewise curve as one path', () => {
    const out = html('curve f = x^2 { where: x < 1, draw: auto }');
    expect(out.match(/class="curve-draw"/g)).toHaveLength(1);
  });

  it('stays out of the way of draw: <expr>', () => {
    const ir = compile(
      'scene plane {\n  x: [-3, 3]\n  y: [-3, 3]\n  param t = 0.5 { range: [0, 1] }\n  curve f = x^2 { draw: t }\n}'
    );
    expect(ir.objects[0]).not.toHaveProperty('drawOn');
  });

  it('only a curve can draw: auto', () => {
    expect(() => html('line l = (0, 0) -> (1, 1) { draw: auto }')).toThrow(/only works on a curve/);
  });

  it('refuses a dashed curve', () => {
    expect(() => html('curve f = x^2 { style: dashed, draw: auto }')).toThrow(/has to be solid/);
  });
});
