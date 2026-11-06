import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, it, expect } from 'vitest';
import { compile } from '@/engine/lang';
import { sceneSchema } from '@/engine/ir/schema';
import { Scene } from '@/engine';
import { PRISM_DOCS, contextFor } from '@/engine/lang/docs';

const plane = (body: string) => compile(`scene plane {\n  x: [0, 10]\n  y: [0, 10]\n${body}\n}`);
const only = (body: string) => plane(body).objects[plane(body).objects.length - 1];
const svg = (body: string) => renderToStaticMarkup(<Scene ir={plane(body)} />);

describe('brace', () => {
  it('compiles to a segment with a label and a side', () => {
    const ir = plane('  brace b = (1, 2) -> (5, 2) { label: "4 s", flip, color: charge }');
    expect(sceneSchema.safeParse(ir).success).toBe(true);
    expect(ir.objects[0]).toMatchObject({
      type: 'brace',
      id: 'b',
      x1: 1,
      y1: 2,
      x2: 5,
      y2: 2,
      label: '4 s',
      flip: true,
    });
  });

  it('keeps ${} in the label live', () => {
    const obj = only(
      '  param w = 3 { range: [1, 5] }\n  brace b = (0, 0) -> (w, 0) { label: "${w} s" }'
    );
    expect(obj).toMatchObject({ type: 'brace', label: { parts: [expect.anything(), ' s'] } });
    expect(
      svg('  param w = 3 { range: [1, 5] }\n  brace b = (0, 0) -> (w, 0) { label: "${w} s" }')
    ).toContain('>3 s<');
  });

  it('wants two points', () => {
    expect(() => plane('  brace b = (1, 2)')).toThrow(/brace must be \(x1,y1\) -> \(x2,y2\)/);
  });

  it('refuses a prop it does not read, with a suggestion', () => {
    expect(() => plane('  brace b = (1, 2) -> (5, 2) { lable: "x" }')).toThrow(
      /brace has no "lable" property.*label/
    );
  });

  it('puts the label above a segment written left to right, and below when flipped', () => {
    const y = (html: string) => Number(/<text[^>]* y="([\d.]+)"/.exec(html)![1]);
    const lineY = (html: string) => Number(/<path d="M [\d.]+ ([\d.]+)/.exec(html)![1]);
    const up = svg('  brace b = (2, 5) -> (8, 5) { label: "a" }');
    const down = svg('  brace b = (2, 5) -> (8, 5) { label: "a", flip }');
    expect(y(up)).toBeLessThan(lineY(up));
    expect(y(down)).toBeGreaterThan(lineY(down));
  });

  it('draws nothing when its two ends meet', () => {
    const html = svg('  brace b = (2, 5) -> (2, 5) { label: "gone" }');
    expect(html).not.toContain('gone');
    expect(html).not.toContain('NaN');
  });
});

describe('dimension', () => {
  it('compiles with a pixel offset', () => {
    expect(only('  dimension d = (0, 2) -> (4, 2) { label: "4 m", offset: -20 }')).toMatchObject({
      type: 'dimension',
      label: '4 m',
      offset: -20,
    });
  });

  it('wants the offset to be a constant', () => {
    expect(() => plane('  param k = 3\n  dimension d = (0, 2) -> (4, 2) { offset: k }')).toThrow(
      /"k" is not a compile-time value/
    );
  });

  it('draws a line and two caps', () => {
    const html = svg('  dimension d = (2, 5) -> (8, 5) { label: "6 m" }');
    expect(html.match(/<line/g)!.length).toBeGreaterThanOrEqual(3);
    expect(html).toContain('>6 m<');
  });
});

describe('slope', () => {
  it('compiles with a label per leg', () => {
    expect(only('  slope s = (1, 3) -> (3, 9) { run: "2 s", rise: "6 C", over }')).toMatchObject({
      type: 'slope',
      run: '2 s',
      rise: '6 C',
      over: true,
    });
  });

  it('is dashed unless told otherwise', () => {
    expect(svg('  slope s = (1, 3) -> (3, 9)')).toContain('stroke-dasharray');
    expect(svg('  slope s = (1, 3) -> (3, 9) { style: solid }')).not.toContain('stroke-dasharray');
  });

  it('puts the corner under the second point, or over the first', () => {
    const corner = (html: string) => / L ([\d.]+) ([\d.]+) L /.exec(html)!.slice(1).map(Number);
    const under = corner(svg('  slope s = (2, 2) -> (8, 8)'));
    const over = corner(svg('  slope s = (2, 2) -> (8, 8) { over }'));
    expect(under[0]).toBeGreaterThan(over[0]);
    expect(under[1]).toBeGreaterThan(over[1]);
  });

  it('draws nothing for a flat or a vertical pair', () => {
    expect(svg('  slope s = (1, 3) -> (1, 9) { rise: "gone" }')).not.toContain('gone');
    expect(svg('  slope s = (1, 3) -> (5, 3) { run: "gone" }')).not.toContain('gone');
  });
});

describe('callout', () => {
  it('compiles to a note and its target', () => {
    const obj = only('  callout tip at (6, 6) = "the peak" { to: (2, 4), size: 16 }');
    expect(obj).toMatchObject({
      type: 'callout',
      id: 'tip',
      x: 6,
      y: 6,
      tx: 2,
      ty: 4,
      text: 'the peak',
      fontSize: 16,
    });
  });

  it('needs no id', () => {
    expect(only('  callout at (6, 6) = "the peak" { to: (2, 4) }')).toMatchObject({
      type: 'callout',
    });
  });

  it('needs a target', () => {
    expect(() => plane('  callout at (6, 6) = "the peak"')).toThrow(/callout needs a to: \(x, y\)/);
  });

  it('turns its text away from the target', () => {
    expect(svg('  callout at (6, 6) = "note" { to: (2, 4) }')).toContain('text-anchor="start"');
    expect(svg('  callout at (2, 6) = "note" { to: (6, 4) }')).toContain('text-anchor="end"');
    expect(svg('  callout at (4, 8) = "note" { to: (4, 4) }')).toContain('text-anchor="middle"');
  });
});

describe('angle', () => {
  it('compiles three points, the vertex in the middle', () => {
    const obj = only('  angle a = [(5, 0), (1, 0), (4, 3)] { label: "θ", r: 30 }');
    expect(obj).toMatchObject({
      type: 'angle',
      ax: 5,
      ay: 0,
      x: 1,
      y: 0,
      bx: 4,
      by: 3,
      label: 'θ',
      r: 30,
    });
  });

  it('wants exactly three points', () => {
    expect(() => plane('  angle a = [(5, 0), (1, 0)]')).toThrow(/angle needs three points/);
    expect(() => plane('  angle a = (5, 0)')).toThrow(/angle needs three points/);
  });

  it('draws an arc of the asked radius, or a square corner', () => {
    expect(svg('  angle a = [(5, 0), (1, 0), (4, 3)] { r: 30 }')).toContain(' A 30 30 ');
    const right = svg('  angle a = [(5, 1), (1, 1), (1, 5)] { right }');
    expect(right).not.toMatch(/ A \d/);
    expect(right).toMatch(/<path d="M [\d. ]+ L [\d. ]+ L [\d. ]+"/);
  });

  it('marks the smaller angle whichever ray comes first', () => {
    const sweep = (html: string) => / A 24 24 0 0 (\d) /.exec(html)![1];
    const one = svg('  angle a = [(5, 1), (1, 1), (4, 4)]');
    const other = svg('  angle a = [(4, 4), (1, 1), (5, 1)]');
    expect(sweep(one)).not.toBe(sweep(other));
  });
});

describe('highlight', () => {
  it('compiles to a padded box', () => {
    expect(only('  highlight h = (1, 0) -> (2, 4) { pad: 6, opacity: 0.3 }')).toMatchObject({
      type: 'highlight',
      pad: 6,
      opacity: 0.3,
    });
  });

  it('draws a rounded rect that takes no clicks', () => {
    const html = svg('  highlight h = (1, 1) -> (4, 4)');
    expect(html).toMatch(/<rect[^>]* rx="6"[^>]* pointer-events="none"/);
  });
});

describe('where annotations are allowed', () => {
  it('a circuit takes them', () => {
    const ir = compile(
      'scene circuit {\n  x: [-1, 9]\n  y: [-1, 5]\n  battery B = (0, 0) -> (0, 4) { emf: 6 }\n  resistor R = (0, 4) -> (8, 4) { ohm: 3 }\n  wire (8, 4) -> (8, 0)\n  wire (8, 0) -> (0, 0)\n  brace b = (0, 4) -> (8, 4) { label: "${V_R} V" }\n}'
    );
    expect(ir.objects[ir.objects.length - 1]).toMatchObject({ type: 'brace' });
  });

  it('a numberline takes a brace', () => {
    const ir = compile('scene numberline {\n  x: [0, 10]\n  brace b = (1, 0) -> (5, 0)\n}');
    expect(ir.objects[0]).toMatchObject({ type: 'brace' });
  });

  it('a space3 does not', () => {
    expect(() =>
      compile(
        'scene space3 {\n  x: [0, 10]\n  y: [0, 10]\n  z: [0, 10]\n  brace b = (1, 2) -> (5, 2)\n}'
      )
    ).toThrow(/brace needs a plane, a numberline, a circuit or a magnet scene, not a space3/);
  });
});

describe('annotation docs', () => {
  const section = PRISM_DOCS.sections.find((s) => s.id === 'annotations')!;

  it('are on the reference site', () => {
    expect(section.entries.map((e) => e.keyword)).toEqual([
      'brace',
      'dimension',
      'slope',
      'callout',
      'angle',
      'highlight',
    ]);
  });

  it('reach the ai prompt when a request names one, so the generators can use them', () => {
    const ctx = contextFor('scene', 'mark the gap with a brace');
    for (const entry of section.entries) expect(ctx).toContain(`### ${entry.keyword}`);
  });
});
