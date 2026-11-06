import { readFileSync } from 'node:fs';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, it, expect } from 'vitest';
import { compile, compileLesson } from '@/engine/lang';
import { Scene } from '@/engine';

const plane = (props: string) =>
  compile(
    `scene plane {\n  x: [-5, 5]\n  y: [-5, 5]\n  point p = (1, 2) { label: "P"${props} }\n}`
  );
const space = (props: string) =>
  compile(
    `scene space3 {\n  x: [-3, 3]\n  y: [-3, 3]\n  z: [-3, 3]\n  point3 p = (1, 2, 1) { label: "P"${props} }\n}`
  );

const labelAt = (html: string, text: string) => {
  const m = html.match(new RegExp(`<text[^>]* x="([\\d.-]+)" y="([\\d.-]+)"[^>]*>${text}</text>`));
  return m ? [Number(m[1]), Number(m[2])] : null;
};
const render = (ir: any) => renderToStaticMarkup(React.createElement(Scene, { ir }));

describe('labelOffset on point and point3', () => {
  it('parses to a pair, and is absent from the IR when not written', () => {
    expect((plane(', labelOffset: (-12, 6)').objects[0] as any).labelOffset).toEqual([-12, 6]);
    expect((space(', labelOffset: (4, -9)').objects[0] as any).labelOffset).toEqual([4, -9]);
    expect('labelOffset' in (plane('').objects[0] as any)).toBe(false);
    expect('labelOffset' in (space('').objects[0] as any)).toBe(false);
  });

  it('takes only a pair of numbers', () => {
    expect(() => plane(', labelOffset: 5')).toThrow(/labelOffset/);
    expect(() => space(', labelOffset: (1, 2, 3)')).toThrow(/labelOffset/);
  });

  it('moves a plane point label by exactly (dx, dy)', () => {
    const base = labelAt(render(plane('')), 'P')!;
    const moved = labelAt(render(plane(', labelOffset: (-12, 6)')), 'P')!;
    expect(base).not.toBeNull();
    expect([moved[0] - base[0], moved[1] - base[1]]).toEqual([-12, 6]);
  });

  it('moves a point3 label by exactly (dx, dy) after projection', () => {
    const base = labelAt(render(space('')), 'P')!;
    const moved = labelAt(render(space(', labelOffset: (4, -9)')), 'P')!;
    expect(base).not.toBeNull();
    expect([moved[0] - base[0], moved[1] - base[1]]).toEqual([4, -9]);
  });
});

describe('ar-3d-2 sg2-name-cos', () => {
  it('compiles with its (2, 0, 0) label nudged off the segment', () => {
    const lesson = compileLesson(readFileSync('prisma/lessons/ar-3d-2.prism', 'utf8'));
    const slide = lesson.slides.find((s) => s.id === 'sg2-name-cos')!;
    const f = (slide.scene as any).objects.find((o: any) => o.id === 'F');
    expect(f.labelOffset).toEqual([-72, 0]);
  });
});
