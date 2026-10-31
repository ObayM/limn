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
