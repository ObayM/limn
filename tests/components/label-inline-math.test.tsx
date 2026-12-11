import React from 'react';
import { describe, it, expect } from 'vitest';
import { render } from '@testing-library/react';
import { compile } from '@/engine/lang';
import { sceneSchema } from '@/engine/ir/schema';
import { Scene } from '@/engine/runtime/Scene';
import { MathNotationProvider } from '@/engine/artex/context';

const SCENE = sceneSchema.parse(
  compile(
    'scene plane {\n' +
      '  x: [-4, 4]\n' +
      '  y: [-3, 3]\n' +
      '  param n = 2 { range: [0, 5], step: 1 }\n' +
      '  label at (0, 0) = "$x^${n}$ grows <fast>"\n' +
      '}'
  )
);

const labelBox = (notation: 'latin' | 'ar') =>
  render(
    <MathNotationProvider notation={notation}>
      <Scene ir={SCENE} />
    </MathNotationProvider>
  ).container.querySelector('[data-label-box]')!;

describe('a plain label with inline math', () => {
  it('typesets the math and keeps the words as text', () => {
    const box = labelBox('latin');
    expect(box.querySelector('.katex')).toBeTruthy();
    expect(box.textContent).not.toContain('$');
    expect(box.textContent).toContain(' grows <fast>');
  });

  it('uses arabic notation for the math in an arabic lesson', () => {
    const box = labelBox('ar');
    expect(box.querySelector('math.artex')).toBeTruthy();
    expect(box.textContent).not.toContain('$');
  });
});
