import React from 'react';
import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { compile } from '@/engine/lang';
import { sceneSchema } from '@/engine/ir/schema';
import { Scene } from '@/engine/runtime/Scene';

const SCENE = sceneSchema.parse(
  compile(
    'scene plane {\n' +
      '  x: [-4, 4]\n' +
      '  y: [-3, 3]\n' +
      '  param Q = 2 { range: [0, 10], step: 1 }\n' +
      '  param n = 2 { range: [1, 5], step: 1 }\n' +
      '  bool on = true\n' +
      '  choice mode = "f" { options: ["f", "v"] }\n' +
      '  slider Q { label: "Q (µC)" }\n' +
      '  stepper n { label: "t (s)" }\n' +
      '  toggle on { label: "v (cm/s)" }\n' +
      '  picker mode { label: "I (mA)" }\n' +
      '}'
  )
);

describe('control labels', () => {
  it.each(['Q (µC)', 't (s)', 'v (cm/s)', 'I (mA)'])(
    'shows %s as written, since capitals turn micro into mega',
    (label) => {
      render(<Scene ir={SCENE} />);
      const span = screen.getAllByText(label).find((el) => el.tagName === 'SPAN');
      expect(span).toBeDefined();
      expect(span?.className).not.toMatch(/\buppercase\b/);
    }
  );
});
