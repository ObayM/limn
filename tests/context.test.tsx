import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, it, expect } from 'vitest';
import { compile } from '@/engine/lang';
import { Scene } from '@/engine';

const html = (src: string) =>
  renderToStaticMarkup(React.createElement(Scene, { ir: compile(src) }));

const NEUTRAL = 'var(--scene-neutral)';
const LABEL = 'var(--color-neutral-600)';

describe('context objects', () => {
  it('a flag on a scene object compiles to context: true', () => {
    const ir = compile(
      'scene plane {\n  x: [0, 4]\n  y: [0, 4]\n  curve f = x { context }\n  curve g = x\n}'
    );
    expect(ir.objects.map((o) => (o as { context?: boolean }).context)).toEqual([true, undefined]);
  });

  it('draws a curve in neutral at hairline width, whatever colour it asked for', () => {
    const out = html(
      'scene plane {\n  x: [0, 4]\n  y: [0, 4]\n  curve f = x { color: primary }\n  curve g = 2 * x { color: danger, width: 5, context }\n}'
    );
    const paths = out.match(/<path[^>]*data-curve[^>]*>/g)!;
    expect(paths[0]).toContain('stroke="var(--scene-primary)"');
    expect(paths[0]).toContain('stroke-width="3.5"');
    expect(paths[1]).toContain(`stroke="${NEUTRAL}"`);
    expect(paths[1]).toContain('stroke-width="1.5"');
  });

  it('draws a line, a polygon and its label the same way, with half the fill', () => {
    const out = html(
      `scene plane {
  x: [0, 4]
  y: [0, 4]
  line l = (0, 0) -> (1, 1) { color: danger, context }
  polygon p = [(0, 0), (1, 0), (1, 1)] { color: success, context }
  point q = (2, 2) { color: accent, label: "Q", context }
}`
    );
    expect(out).not.toContain('--scene-danger');
    expect(out).not.toContain('--scene-success');
    expect(out).not.toContain('--scene-accent');
    expect(out).toMatch(/<line[^>]*stroke="var\(--scene-neutral\)"[^>]*stroke-width="1.5"/);
    expect(out).toMatch(/<polygon[^>]*fill-opacity="0.075"/);
    expect(out).toMatch(new RegExp(`<text[^>]*fill="${LABEL.replace(/[()]/g, '\\$&')}"[^>]*>Q`));
  });

  it('leaves an unflagged object alone', () => {
    const out = html(
      'scene plane {\n  x: [0, 4]\n  y: [0, 4]\n  line l = (0, 0) -> (1, 1) { color: danger }\n}'
    );
    expect(out).toContain('--scene-danger');
    expect(out).not.toContain(NEUTRAL);
  });

  it('works in space3', () => {
    const out = html(
      `scene space3 {
  x: [0, 2]
  y: [0, 2]
  z: [0, 2]
  segment3 s = (0, 0, 0) -> (1, 1, 1) { color: danger, context }
  point3 a = (1, 1, 1) { color: accent, label: "A", context }
  polygon3 f = [(0, 0, 0), (1, 0, 0), (0, 1, 0)] { color: success, context }
}`
    );
    expect(out).not.toContain('--scene-danger');
    expect(out).not.toContain('--scene-accent');
    expect(out).not.toContain('--scene-success');
    expect(out).toMatch(/<g stroke="var\(--scene-neutral\)"[^>]*><line[^>]*stroke-width="1.5"/);
    expect(out).toMatch(/<polygon[^>]*fill-opacity="0.11"/);
    expect(out).toContain(`fill="${LABEL}"`);
  });

  it('works on a numberline', () => {
    const out = html(
      'scene numberline {\n  x: [0, 10]\n  point a = (2, 0) { color: danger, label: "a", context }\n}'
    );
    expect(out).not.toContain('--scene-danger');
    expect(out).toContain(`fill="${NEUTRAL}"`);
    expect(out).toContain(`fill="${LABEL}"`);
  });
});
