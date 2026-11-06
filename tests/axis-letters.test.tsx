import { readFileSync } from 'node:fs';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, it, expect } from 'vitest';
import { compileLesson } from '@/engine/lang';
import { Scene } from '@/engine';
import { MathNotationProvider } from '@/engine/artex/context';
import { axisLetterOffsets, type LabelAnchor } from '@/engine/renderers/svg/axisLetters';

const frame = { W: 342, H: 240 };
const label = (over: Partial<LabelAnchor>): LabelAnchor => ({
  x: 100,
  y: 100,
  text: 'abcdef',
  size: 13,
  anchor: 'middle',
  ...over,
});

describe('axisLetterOffsets', () => {
  it('leaves a letter alone when no label is near it', () => {
    const out = axisLetterOffsets(
      [{ x: 200, y: 100, angle: 0 }],
      [label({ x: 60, y: 200 })],
      frame
    );
    expect(out).toEqual([[0, 0]]);
  });

  it('pushes a letter outward along its axis until it clears a label', () => {
    const [[dx, dy]] = axisLetterOffsets(
      [{ x: 100, y: 100, angle: 0 }],
      [label({ x: 70, y: 100, anchor: 'start' })],
      frame
    );
    expect(dx).toBeGreaterThan(0);
    expect(Math.abs(dy)).toBeLessThan(1e-9);
  });

  it('steps sideways when outward would leave the frame', () => {
    const [[dx, dy]] = axisLetterOffsets(
      [{ x: 100, y: 236, angle: Math.PI / 2 }],
      [label({ x: 100, y: 230 })],
      frame
    );
    expect(dy).toBeLessThanOrEqual(1e-9);
    expect(Math.abs(dx)).toBeGreaterThan(0);
  });

  it('moves each letter on its own', () => {
    const out = axisLetterOffsets(
      [
        { x: 100, y: 100, angle: 0 },
        { x: 300, y: 50, angle: 0 },
      ],
      [label({ x: 100, y: 100 })],
      frame
    );
    expect(out[0][0]).toBeGreaterThan(0);
    expect(out[1]).toEqual([0, 0]);
  });

  it('ignores a label that is not there', () => {
    expect(axisLetterOffsets([{ x: 100, y: 100, angle: 0 }], [], frame)).toEqual([[0, 0]]);
  });
});

describe('an axis letter gives way to a label3 (SSR, #232)', () => {
  const src = readFileSync('tests/fixtures/axis-letter-labels.prism', 'utf8');
  const at = src.indexOf('id: "sg1-name"');
  const end = src.lastIndexOf('\n}');
  const lettersOf = (lesson: string) => {
    const slide = compileLesson(lesson).slides.find((s) => s.id === 'sg1-name')!;
    const html = renderToStaticMarkup(
      <MathNotationProvider notation="ar">
        <Scene ir={slide.scene!} />
      </MathNotationProvider>
    );
    const found = [
      ...html.matchAll(/<text x="([\d.-]+)" y="([\d.-]+)"[^>]*font-size="12" font-weight="700"/g),
    ];
    return found.slice(0, 3).map((m) => [Number(m[1]), Number(m[2])]);
  };
  const turned = (s: string) =>
    s.slice(0, at) + s.slice(at, end).replace('param az = 55', 'param az = 90') + s.slice(end);
  const bare = (s: string) =>
    s.slice(0, at) + s.slice(at, end).replace(/\n\s+(?:label3|morph) [^\n]+/g, '') + s.slice(end);

  it('moves the x letter off the label it would sit on', () => {
    const withLabels = lettersOf(turned(src));
    const without = lettersOf(turned(bare(src)));
    expect(withLabels).toHaveLength(3);
    expect(withLabels[0]).not.toEqual(without[0]);
    expect(withLabels[1]).toEqual(without[1]);
    expect(withLabels[2]).toEqual(without[2]);
  });
});
