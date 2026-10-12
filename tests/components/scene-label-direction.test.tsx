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
      '  param Q = 2 { range: [0, 10], step: 1 }\n' +
      '  label at (0, 0) = "الميل 1 = ${Q} A"\n' +
      '  label at (0, 1) = "Q = ${Q} C"\n' +
      '}'
  )
);

describe('an arabic label in a latin-notation scene', () => {
  it('reads right to left with the number and unit kept together', () => {
    const { container } = render(
      <MathNotationProvider notation="latin">
        <Scene ir={SCENE} />
      </MathNotationProvider>
    );
    const texts = [...container.querySelectorAll('svg text')].map((t) => t.textContent);
    expect(texts).toContain('\u2067الميل 1 = \u20662 A\u2069\u2069');
    expect(texts).toContain('Q = 2 C');
  });
});
