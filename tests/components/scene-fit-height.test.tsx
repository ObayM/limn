import React from 'react';
import { describe, it, expect } from 'vitest';
import { render } from '@testing-library/react';
import { compile } from '@/engine/lang';
import { sceneSchema } from '@/engine/ir/schema';
import { Scene } from '@/engine/runtime/Scene';

const heightOf = (src: string) => {
  const { container } = render(<Scene ir={sceneSchema.parse(compile(src))} />);
  return Number(container.querySelector('svg')!.getAttribute('viewBox')!.split(' ')[3]);
};

describe('a scene laid out by the compiler', () => {
  it('takes its height from its range, so a short timeline sits in a short frame', () => {
    const h = heightOf(
      'scene timeline {\n  x: [0, 24]\n  event a = 1 { label: "First feed" }\n  event b = 24 { label: "Discharge" }\n}'
    );
    expect(h).toBeLessThan(150);
  });

  it('leaves a plane scene at its usual height', () => {
    expect(heightOf('scene plane {\n  x: [0, 10]\n  y: [0, 2]\n  aspect: equal\n}')).toBe(384);
  });
});
