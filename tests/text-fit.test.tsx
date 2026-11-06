import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, it, expect } from 'vitest';
import { compile } from '@/engine/lang';
import { Scene } from '@/engine';
import { keepInFrame, textWidth, wrapWords } from '@/engine/renderers/svg/textFit';

describe('wrapWords', () => {
  it('leaves a line that fits alone', () => {
    expect(wrapWords('short label', 14, 300)).toEqual(['short label']);
  });

  it('breaks a long line at spaces so every line fits the width', () => {
    const lines = wrapWords(
      'the two dashed waves add up to the solid one, peaking at 3.16',
      14,
      300
    );
    expect(lines.length).toBeGreaterThan(1);
    for (const line of lines) expect(line.length * 14 * 0.6).toBeLessThanOrEqual(300);
    expect(lines.join(' ')).toBe('the two dashed waves add up to the solid one, peaking at 3.16');
  });

  it('keeps a single word wider than the frame whole', () => {
    expect(wrapWords('supercalifragilisticexpialidocious', 14, 100)).toEqual([
      'supercalifragilisticexpialidocious',
    ]);
  });
});

describe('keepInFrame', () => {
  it('keeps a centred label inside both edges', () => {
    expect(keepInFrame(10, 100, 322)).toBe(53);
    expect(keepInFrame(310, 100, 322)).toBe(269);
    expect(keepInFrame(160, 100, 322)).toBe(160);
  });

  it('centres a label wider than the frame', () => {
    expect(keepInFrame(10, 400, 322)).toBe(161);
  });

  it('measures arabic narrower than latin', () => {
    expect(textWidth('الحركة', 13)).toBeLessThan(textWidth('abcdef', 13));
  });
});

describe('a plain label wider than the scene', () => {
  const scene = (text: string) =>
    compile(`scene plane {\n  x: [0, 10]\n  y: [0, 10]\n  label l at (0, 5) = "${text}"\n}`);
  const render = (ir: unknown) =>
    renderToStaticMarkup(React.createElement(Scene, { ir: ir as never }));

  it('wraps onto lines inside the frame', () => {
    const html = render(
      scene(
        'the two dashed waves add up to the solid one, peaking at three point one six and then some more words'
      )
    );
    expect(html.match(/<tspan/g)!.length).toBeGreaterThan(1);
  });

  it('stays one run of text when it fits', () => {
    expect(render(scene('fits'))).not.toContain('<tspan');
  });
});

describe('a label3 near the edge of a space3 scene', () => {
  const html = (at: string) =>
    renderToStaticMarkup(
      React.createElement(Scene, {
        ir: compile(
          `scene space3 {\n  x: [-3, 3]\n  y: [-3, 3]\n  z: [-3, 3]\n  camera: [30, 20]\n  label3 at (${at}) = "a label long enough to want a lot of room"\n}`
        ) as never,
      })
    );
  const x = (s: string) => Number(s.match(/<text x="([\d.-]+)"[^>]*>a label/)![1]);

  it('moves toward the middle instead of running off the left edge', () => {
    expect(x(html('-3, -3, 0'))).toBeGreaterThan(70);
  });

  it('leaves a label that has room where its anchor puts it', () => {
    const [a, b] = [x(html('0, 0, 0')), x(html('0.01, 0, 0'))];
    expect(Math.abs(a - b)).toBeLessThan(1);
  });
});
