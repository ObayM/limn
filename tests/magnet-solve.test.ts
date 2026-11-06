import { describe, it, expect } from 'vitest';
import {
  EMPTY,
  MU0,
  SCALE,
  barField,
  fieldAt,
  magnitude,
  wireField,
  type Bar,
  type Sources,
  type Wire,
} from '@/engine/magnet/solve';

const perp = (id: string, x: number, y: number, I: number): Wire => ({
  id,
  kind: 'perp',
  x,
  y,
  I,
});
const scene = (extra: Partial<Sources>): Sources => ({ ...EMPTY, ...extra });
const near = (a: number, b: number, rel = 1e-9) =>
  Math.abs(a - b) <= rel * Math.max(Math.abs(b), 1e-30);

describe('the field of a long straight wire', () => {
  it('is mu I / (2 pi d): 3 A at 5 cm gives 1.2e-5 T', () => {
    const s = scene({ wires: [perp('W', 0, 0, 3)] });
    expect(near(magnitude(fieldAt(s, 5, 0)), 1.2e-5)).toBe(true);
    expect(near(magnitude(fieldAt(s, 0, -5)), 1.2e-5)).toBe(true);
    expect(near((MU0 * 3) / (2 * Math.PI * 0.05), 1.2e-5)).toBe(true);
  });

  it('runs counter-clockwise round a wire with the current out of the page', () => {
    const s = scene({ wires: [perp('W', 0, 0, 3)] });
    const at = (x: number, y: number) => fieldAt(s, x, y);
    expect(Math.sign(at(5, 0)[1])).toBe(1);
    expect(Math.sign(at(0, 5)[0])).toBe(-1);
    expect(Math.sign(at(-5, 0)[1])).toBe(-1);
    expect(Math.sign(at(0, -5)[0])).toBe(1);
    expect(at(5, 0)[0]).toBeCloseTo(0, 18);
    expect(at(5, 0)[2]).toBe(0);
  });

  it('runs clockwise when the current goes into the page', () => {
    const s = scene({ wires: [perp('W', 0, 0, -3)] });
    expect(Math.sign(fieldAt(s, 5, 0)[1])).toBe(-1);
    expect(Math.sign(fieldAt(s, 0, 5)[0])).toBe(1);
  });

  it('is a hundred times stronger at the same distance when a unit is a centimetre, not a metre', () => {
    const cm = scene({ wires: [perp('W', 0, 0, 3)], scale: SCALE.cm });
    const m = scene({ wires: [perp('W', 0, 0, 3)], scale: SCALE.m });
    expect(near(magnitude(fieldAt(cm, 5, 0)) / magnitude(fieldAt(m, 5, 0)), 100)).toBe(true);
    expect(near(magnitude(fieldAt(m, 5, 0)), 1.2e-7)).toBe(true);
  });

  it('follows the permeability it is given', () => {
    const s = scene({ wires: [perp('W', 0, 0, 3)], mu: 2 * MU0 });
    expect(near(magnitude(fieldAt(s, 5, 0)), 2.4e-5)).toBe(true);
  });
});

describe('two wires', () => {
  const pair = (second: number) => scene({ wires: [perp('A', 0, 0, 2), perp('B', 20, 0, second)] });

  it('with currents the same way cancel 8 cm from the 2 A wire, 20 cm from the 3 A one', () => {
    const s = pair(3);
    expect(magnitude(fieldAt(s, 8, 0))).toBeLessThan(1e-15);
    expect(magnitude(fieldAt(s, 7, 0))).toBeGreaterThan(1e-6);
    expect(magnitude(fieldAt(s, 9, 0))).toBeGreaterThan(1e-6);
  });

  it('with opposite currents never cancel between them', () => {
    const s = pair(-3);
    for (let x = 0.5; x < 20; x += 0.5) expect(magnitude(fieldAt(s, x, 0))).toBeGreaterThan(1e-6);
    const sum = near(
      fieldAt(s, 8, 0)[1],
      (MU0 * 2) / (2 * Math.PI * 0.08) + (MU0 * 3) / (2 * Math.PI * 0.12)
    );
    expect(sum).toBe(true);
  });

  it('give each wire its own share of a point, and the sum is the total', () => {
    const s = pair(3);
    const [a, b] = s.wires;
    const total = fieldAt(s, 5, 3);
    const parts = [wireField(s, a, 5, 3), wireField(s, b, 5, 3)];
    expect(near(total[0], parts[0][0] + parts[1][0])).toBe(true);
    expect(near(total[1], parts[0][1] + parts[1][1])).toBe(true);
  });
});

describe('a wire in the earth field', () => {
  const earth = (dir: 1 | -1) =>
    scene({
      wires: [perp('W', 0, 0, 10)],
      uniforms: [{ id: 'e', B: [dir * 2e-5, 0, 0] }],
    });

  it('has its neutral point at d = mu I / (2 pi B_e), on the side its field opposes the earth', () => {
    const d = (MU0 * 10) / (2 * Math.PI * 2e-5) / SCALE.cm;
    expect(d).toBeCloseTo(10, 9);
    expect(magnitude(fieldAt(earth(1), 0, d))).toBeLessThan(1e-12);
    expect(magnitude(fieldAt(earth(-1), 0, -d))).toBeLessThan(1e-12);
  });

  it('adds up on the other side instead', () => {
    expect(near(magnitude(fieldAt(earth(1), 0, -10)), 4e-5)).toBe(true);
  });

  it('can be a field into the page, which only ever adds to the wire at right angles', () => {
    const s = scene({ wires: [perp('W', 0, 0, 10)], uniforms: [{ id: 'e', B: [0, 0, -3e-5] }] });
    const b = fieldAt(s, 10, 0);
    expect(near(Math.hypot(b[1], b[2]), Math.hypot(2e-5, 3e-5))).toBe(true);
  });

  it('only acts inside its region', () => {
    const s = scene({
      uniforms: [{ id: 'e', B: [1e-4, 0, 0], region: [0, 0, 4, 4] }],
    });
    expect(fieldAt(s, 2, 2)[0]).toBe(1e-4);
    expect(fieldAt(s, 5, 2)[0]).toBe(0);
    expect(fieldAt(s, 2, -1)[0]).toBe(0);
  });
});

describe('a long wire lying in the page', () => {
  const lying = (I: number) =>
    scene({ wires: [{ id: 'L', kind: 'page', x1: 0, y1: 0, x2: 10, y2: 0, I }] });

  it('points out of the page on its left, looking along the current, and into it on its right', () => {
    const s = lying(2);
    expect(fieldAt(s, 5, 3)[2]).toBeGreaterThan(0);
    expect(fieldAt(s, 5, -3)[2]).toBeLessThan(0);
    expect(near(fieldAt(s, 5, 3)[2], (MU0 * 2) / (2 * Math.PI * 0.03))).toBe(true);
    expect(near(fieldAt(s, 5, -3)[2], -fieldAt(s, 5, 3)[2])).toBe(true);
  });

  it('swaps sides when the current is reversed, and keeps the distance to the whole line', () => {
    expect(fieldAt(lying(-2), 5, 3)[2]).toBeLessThan(0);
    expect(near(fieldAt(lying(2), 50, 3)[2], fieldAt(lying(2), 5, 3)[2])).toBe(true);
    expect(fieldAt(lying(2), 5, 3).slice(0, 2)).toEqual([0, 0]);
  });

  it('is at right angles to the field of a wire through the page, so they add in quadrature', () => {
    const s = scene({
      wires: [perp('P', 0, 8, 2), { id: 'L', kind: 'page', x1: -5, y1: 0, x2: 5, y2: 0, I: 4 }],
    });
    const b = fieldAt(s, 0, 3);
    const expected = Math.hypot((MU0 * 4) / (2 * Math.PI * 0.03), (MU0 * 2) / (2 * Math.PI * 0.05));
    expect(near(magnitude(b), expected)).toBe(true);
    expect(near(b[2], (MU0 * 4) / (2 * Math.PI * 0.03))).toBe(true);
  });
});

describe('a bar magnet', () => {
  const bar: Bar = { id: 'M', x1: -3, y1: 0, x2: 3, y2: 0, m: 1 };
  const s = scene({ bars: [bar] });

  it('pushes out of the N end and into the S end', () => {
    expect(barField(s, bar, -6, 0)[0]).toBeLessThan(0);
    expect(barField(s, bar, 6, 0)[0]).toBeLessThan(0);
    expect(barField(s, bar, 0, 4)[0]).toBeGreaterThan(0);
  });

  it('is left out of the tesla readings unless asked for', () => {
    expect(magnitude(fieldAt(s, 0, 4))).toBe(0);
    expect(magnitude(fieldAt(s, 0, 4, true))).toBeGreaterThan(0);
  });
});

describe('at a source', () => {
  it('stays finite on a wire, on a line, and on a pole', () => {
    const s = scene({
      wires: [perp('W', 1, 1, 5), { id: 'L', kind: 'page', x1: 0, y1: 4, x2: 6, y2: 4, I: 5 }],
      bars: [{ id: 'M', x1: -3, y1: 0, x2: 3, y2: 0, m: 1 }],
    });
    for (const [x, y] of [
      [1, 1],
      [3, 4],
      [-2.64, 0],
      [2.64, 0],
    ]) {
      const b = fieldAt(s, x, y, true);
      expect(b.every(Number.isFinite)).toBe(true);
      expect(magnitude(b)).toBeLessThan(10);
    }
  });

  it('is zero for a wire of no length', () => {
    const s = scene({ wires: [{ id: 'L', kind: 'page', x1: 2, y1: 2, x2: 2, y2: 2, I: 3 }] });
    expect(fieldAt(s, 0, 0)).toEqual([0, 0, 0]);
  });
});
