import React from 'react';
import { describe, it, expect } from 'vitest';
import { render } from '@testing-library/react';
import { compile } from '@/engine/lang';
import { Scene } from '@/engine';

const texts = (x: string) => {
  const { container } = render(
    <Scene
      ir={compile(
        `scene plane {\n  x: ${x}\n  y: [0, 7] { name: "I", unit: "A", quantity: current }\n  grid\n  axes\n}`
      )}
    />
  );
  return [...container.querySelectorAll('svg text')].map((t) => t.textContent);
};

describe('axis titles on a plane', () => {
  it('writes the title the way the book does, symbol in the quantity colour', () => {
    const { container } = render(
      <Scene
        ir={compile(
          'scene plane {\n  x: [0, 10]\n  y: [0, 48] { name: "Q", unit: "C", quantity: charge }\n}'
        )}
      />
    );
    const title = [...container.querySelectorAll('svg text')].find(
      (t) => t.textContent === 'Q (C)'
    )!;
    const symbol = title.querySelector('tspan')!;
    expect(symbol.getAttribute('fill')).toBe('var(--scene-charge)');
    expect(symbol.getAttribute('font-style')).toBe('italic');
  });

  it('moves the last tick out from under the x title', () => {
    expect(texts('[0, 50]')).toContain('50');
    const titled = texts('[0, 50] { name: "t", unit: "s" }');
    expect(titled).toContain('t (s)');
    expect(titled).not.toContain('50');
    expect(titled).toContain('40');
  });
});
