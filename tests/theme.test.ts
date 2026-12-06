import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { createElement } from 'react';
import { resolveColor, themeTex, texColors } from '@/engine/colors';
import { COLOR_TOKENS } from '@/engine/roles';
import { compile } from '@/engine/lang';
import { Scene } from '@/engine';

describe('scene colours come from variables', () => {
  it('resolves tokens to variables and leaves raw css alone', () => {
    expect(resolveColor('accent')).toBe('var(--scene-accent)');
    expect(resolveColor()).toBe('var(--scene-primary)');
    expect(resolveColor('#123456')).toBe('#123456');
  });

  it('swaps the hex katex needs back out for the variable', () => {
    expect(texColors('\\textcolor{danger}{x}')).toBe('\\textcolor{#ef4444}{x}');
    expect(themeTex('<span style="color:#ef4444;">x</span>')).toBe(
      '<span style="color:var(--scene-danger);">x</span>'
    );
    expect(themeTex('<span style="color:#123456;">x</span>')).toBe(
      '<span style="color:#123456;">x</span>'
    );
  });

  it('gives every colour its own hex, or katex could not be mapped back to the variable', () => {
    const hexes = COLOR_TOKENS.map(
      (t) => texColors(`\\textcolor{${t}}{x}`).match(/#[0-9a-f]{6}/)?.[0]
    );
    expect(hexes.every(Boolean)).toBe(true);
    expect(new Set(hexes).size).toBe(COLOR_TOKENS.length);
    COLOR_TOKENS.forEach((t, i) =>
      expect(themeTex(`<span style="color:${hexes[i]};">x</span>`)).toBe(
        `<span style="color:var(--scene-${t});">x</span>`
      )
    );
  });

  it('never paints a literal white into a scene', () => {
    const scene = compile(`scene plane {
      x: [-2, 2]
      y: [-2, 2]
      grid
      axes
      curve f = x^2 { color: accent }
      point p = (1, 1) { label: "P", open }
      label at (1, 1.5) = "y = \\textcolor{danger}{x}^2" { tex, color: primary }
    }`);
    const html = renderToStaticMarkup(createElement(Scene, { ir: scene }));
    expect(html).toContain('var(--scene-accent)');
    expect(html).toContain('color:var(--scene-danger)');
    expect(html).not.toMatch(/"white"|#fff\b|#ffffff|rgba\(255, ?255, ?255/i);
  });
});

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });
}

describe('hardcoded white stays out of the app', () => {
  const files = walk('src').filter((f) => /\.(jsx?|tsx?)$/.test(f));

  it('uses bg-card for surfaces, keeping white only for knobs', () => {
    const hits = files.flatMap((f) =>
      readFileSync(f, 'utf8')
        .split('\n')
        .filter((l) => /\bbg-white\b/.test(l))
        .map((l) => `${f}: ${l.trim()}`)
    );
    expect(hits.every((h) => /rounded-full/.test(h))).toBe(true);
    expect(hits.length).toBeLessThanOrEqual(4);
  });

  it('keeps white out of the scene renderers', () => {
    const renderers = files.filter((f) => f.startsWith(join('src', 'engine', 'renderers')));
    const hits = renderers.filter((f) =>
      /['"]white['"]|rgba\(255, ?255, ?255/.test(readFileSync(f, 'utf8'))
    );
    expect(hits).toEqual([]);
  });
});
