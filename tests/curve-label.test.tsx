import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, it, expect } from 'vitest';
import { compile } from '@/engine/lang';
import { sceneSchema } from '@/engine/ir/schema';
import { Scene } from '@/engine';
import { MathNotationProvider } from '@/engine/artex/context';
import { planeCoords } from '@/engine/renderers/svg/coords';

const scene = (body: string) => compile(`scene plane {\n  x: [0, 4]\n  y: [0, 10]\n${body}\n}`);

const render = (body: string, notation: 'latin' | 'ar' = 'latin') => {
  const markup = renderToStaticMarkup(
    <MathNotationProvider notation={notation}>
      <Scene ir={sceneSchema.parse(scene(body))} />
    </MathNotationProvider>
  );
  const [, W, H] = /viewBox="0 0 (\d+) (\d+)"/.exec(markup)!.map(Number);
  const curve = /<g[^>]*data-obj="f"[^>]*>([\s\S]*?)<\/g>/.exec(markup)?.[1] ?? '';
  const fo = /<foreignObject[^>]*data-label[^>]*>/.exec(curve)?.[0];
  return {
    markup,
    curve,
    cx: planeCoords([0, 4], [0, 10], W, H),
    at: fo
      ? {
          x: Number(/ x="(-?[\d.]+)"/.exec(fo)![1]),
          y: Number(/ y="(-?[\d.]+)"/.exec(fo)![1]),
        }
      : undefined,
  };
};

describe('a label on a curve', () => {
  it('compiles to the curve, live text and all', () => {
    const [plain] = scene('  curve f = x^2 { label: "f(x)" }').objects;
    expect(plain).toMatchObject({ type: 'curve', label: 'f(x)' });
    const [live] = scene('  param a = 2\n  curve f = a*x^2 { label: "${a}x^2" }').objects;
    expect((live as { label: unknown }).label).toMatchObject({ parts: [{}, 'x^2'] });
  });

  it('refuses a label that is not a string', () => {
    expect(() => scene('  curve f = x^2 { label: 3 }')).toThrow(/label: needs a string/);
    expect(() => scene('  curve f = x^2 { label: f }')).toThrow(/label: needs a string/);
    expect(() => scene('  curve f = x^2 { label }')).toThrow(/curve label: needs a value/);
  });

  it('sits just above and right of the last point of the curve still in view', () => {
    const { at, cx } = render('  curve f = x^2 { label: "f(x)" }');
    const X = cx.toX(3.15);
    const Y = cx.toY(3.15 ** 2);
    expect(at!.x).toBeGreaterThan(X);
    expect(at!.x).toBeLessThan(X + 12);
    expect(at!.y + 18).toBeLessThan(Y);
    expect(at!.y + 18).toBeGreaterThan(Y - 20);
  });

  it('follows the pen while the curve is still being drawn', () => {
    const { at, cx } = render('  param d = 0.5\n  curve f = x { draw: d, label: "f" }');
    expect(at!.x).toBeGreaterThan(cx.toX(2));
    expect(at!.x).toBeLessThan(cx.toX(2) + 12);
  });

  it('is tex in the colour of the curve', () => {
    const { curve } = render('  curve f = x^2 { color: accent, label: "f(x)" }');
    expect(curve).toContain('color:var(--scene-accent)');
    expect(curve).toContain('class="katex"');
  });

  it('shows the live value', () => {
    const { curve } = render('  param a = 3\n  curve f = a*x { label: "y = ${a}x" }');
    expect(curve).toContain('>3<');
    expect(curve).not.toContain('${');
  });

  it('turns arabic under the arabic notation', () => {
    const { curve } = render('  curve f = x^2 { label: "f(x)" }', 'ar');
    expect(curve).toContain('<math dir="rtl"');
    expect(curve).not.toContain('class="katex"');
  });

  it('draws nothing when no part of the curve is in view', () => {
    const { curve, at } = render('  curve f = x + 100 { label: "f" }');
    expect(curve).toContain('<path');
    expect(at).toBeUndefined();
  });

  it('marks the drawn path so the labels can stay off it', () => {
    expect(render('  curve f = x^2').curve).toMatch(/<path[^>]*data-curve/);
  });
});
