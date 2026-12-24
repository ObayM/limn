import { describe, it, expect } from 'vitest';
import { compile } from '@/engine/lang';
import { fitContent } from '@/engine/renderers/svg/flat/fit';
import { brightestLamp } from '@/engine/circuit/scene';

const plane = (inside: string, extra = '') =>
  compile(`scene plane {
  x: [0, 100]
  y: [0, 100]
  aspect: equal
  axes: false
  ${extra}
  ${inside}
}`);

const box = 'rect r = (40, 40) { w: 20, h: 20 }';

describe('cropping a diagram to what it draws', () => {
  it('closes in on the content and never leaves the authored range', () => {
    const { x, y } = fitContent(plane(box), 640)!;
    expect(x[0]).toBeGreaterThan(20);
    expect(x[0]).toBeLessThan(40);
    expect(x[1]).toBeGreaterThan(60);
    expect(y[1]).toBeGreaterThan(60);
    const edge = fitContent(plane('rect r = (0, 0) { w: 100, h: 100 }'), 640)!;
    expect(edge).toEqual({ x: [0, 100], y: [0, 100] });
  });

  it('makes room for where a slider can take things', () => {
    const moving = plane(
      'param a = 40 { range: [10, 70] }\n  rect r = (a, 40) { w: 20, h: 20 }\n  slider a'
    );
    const { x } = fitContent(moving, 640)!;
    expect(x[0]).toBeLessThan(10);
    expect(x[1]).toBeGreaterThan(90);
  });

  it('leaves graphs and draggable scenes at their authored range', () => {
    expect(fitContent(plane(box, 'grid'), 640)).toBeNull();
    const held = plane(
      `param a = 50 { range: [0, 100] }\n  ${box}\n  point p = (a, 50) { drag: x -> a }`
    );
    expect(fitContent(held, 640)).toBeNull();
  });
});

describe('the brightest a lamp gets', () => {
  it('is its power with the switch closed and the resistance lowest', () => {
    const ir = compile(`scene circuit {
  x: [-1, 9]
  y: [-1, 5]
  bool k = false
  param r = 4 { range: [0, 12] }
  battery B = (0, 0) -> (0, 4) { emf: 12 }
  switch S = (0, 4) -> (8, 4) { closed: k }
  resistor R = (8, 4) -> (8, 0) { ohm: r }
  lamp L = (8, 0) -> (0, 0) { ohm: 6 }
}`);
    expect(brightestLamp(ir)).toBeCloseTo(24, 1);
  });
});
