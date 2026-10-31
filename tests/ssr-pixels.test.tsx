import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, it, expect } from 'vitest';
import { compile } from '@/engine/lang';
import { Scene } from '@/engine';

const html = (src: string) => renderToStaticMarkup(<Scene ir={compile(src)} />);

const TRIG = ['sin', 'cos', 'tan', 'atan2'] as const;

function nudged<T>(run: () => T): T {
  const real = TRIG.map((name) => Math[name]);
  TRIG.forEach((name, i) => {
    const fn = real[i] as (...a: number[]) => number;
    (Math as unknown as Record<string, unknown>)[name] = (...a: number[]) => fn(...a) * (1 + 3e-15);
  });
  try {
    return run();
  } finally {
    TRIG.forEach((name, i) => ((Math as unknown as Record<string, unknown>)[name] = real[i]));
  }
}

const SCENES = {
  plane: `scene plane {
  x: [-3, 3]
  y: [-3, 3]
  for i in range(0, 6) {
    point f"p{i}" = (2*cos(i*1.1), 2*sin(i*1.1))
  }
  vector v = (0, 0) -> (cos(0.7), sin(0.7)) { color: accent }
  arc a = (0, 0) { r: 1.3, from: 17, to: 133 }
  polygon tri = [(cos(1), sin(1)), (cos(2), sin(2)), (cos(3), sin(3))]
  curve f = sin(x)
  angle g = [(cos(0.3), sin(0.3)), (0, 0), (cos(1.9), sin(1.9))] { label: "θ" }
  brace b = (cos(1), sin(1)) -> (cos(2), sin(2)) { label: "w" }
  dimension d = (cos(2), sin(2)) -> (cos(3), sin(3)) { label: "d" }
  callout at (cos(4), sin(4)) = "c" { to: (cos(5), sin(5)) }
}`,
  circuit: `scene circuit {
  x: [-1, 9]
  y: [-1, 5]
  bool k = false
  battery B = (0, 0) -> (0, 4) { emf: 6 }
  switch S = (0, 4) -> (7, 3.3) { closed: k }
  resistor R = (7, 3.3) -> (8, 0) { ohm: 3 }
  wire (8, 0) -> (0, 0)
}`,
  space3: `scene space3 {
  x: [-2, 2]
  y: [-2, 2]
  z: [-2, 2]
  segment3 s = (0, 0, 0) -> (cos(1), sin(1), 0.7) { arrow }
  arc3 t = [(1, 0, 0), (0, 0, 0), (cos(1), sin(1), 0.7)] { r: 0.6 }
  arc3 c = [(cos(2), sin(2), 0), (0, 0, 0), (0, 0, 1)] { right }
  label3 at (0.3, 0.2) = "θ" { fixed }
}`,
};

describe('pixels a scene writes on the server', () => {
  for (const [name, src] of Object.entries(SCENES))
    it(`match a browser whose trig differs in the last digit (${name})`, () => {
      expect(nudged(() => html(src))).toBe(html(src));
    });
});
