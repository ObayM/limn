import { describe, it, expect } from 'vitest';
import {
  MAX_LINE_STEPS,
  MAX_TOTAL_STEPS,
  inBar,
  traceLines,
  type FieldLine,
  type Frame,
  type Pt,
} from '@/engine/magnet/lines';
import { EMPTY, type Sources, type Wire } from '@/engine/magnet/solve';

const frame: Frame = { x0: -10, y0: -6, x1: 10, y1: 6 };
const perp = (id: string, x: number, y: number, I: number): Wire => ({ id, kind: 'perp', x, y, I });
const scene = (extra: Partial<Sources>): Sources => ({ ...EMPTY, ...extra });

const inside = (poly: Pt[], [x, y]: Pt) => {
  let hit = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i];
    const [xj, yj] = poly[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) hit = !hit;
  }
  return hit;
};
const closed = (lines: FieldLine[]) => lines.filter((l) => l.closed);

describe('the field lines of a lone wire', () => {
  const s = scene({ wires: [perp('W', 0, 0, 3)] });
  const lines = traceLines(s, 'W', 8, frame);

  it('are closed circles, one per line asked for', () => {
    expect(lines).toHaveLength(8);
    for (const line of lines) {
      expect(line.closed).toBe(true);
      const [first, last] = [line.pts[0], line.pts[line.pts.length - 1]];
      expect(Math.hypot(first[0] - last[0], first[1] - last[1])).toBeLessThan(1e-9);
      const r = Math.hypot(first[0], first[1]);
      for (const [x, y] of line.pts) expect(Math.abs(Math.hypot(x, y) / r - 1)).toBeLessThan(0.01);
    }
  });

  it('are spaced wider and wider apart with distance', () => {
    const radii = lines.map((l) => Math.hypot(l.pts[0][0], l.pts[0][1]));
    const gaps = radii.slice(1).map((r, i) => r - radii[i]);
    expect(gaps.every((g, i) => i === 0 || g > gaps[i - 1])).toBe(true);
  });

  it('run counter-clockwise for a current out of the page and clockwise into it', () => {
    const turn = (line: FieldLine) => {
      const [a, b] = line.pts;
      return a[0] * (b[1] - a[1]) - a[1] * (b[0] - a[0]);
    };
    expect(turn(lines[0])).toBeGreaterThan(0);
    const into = traceLines(scene({ wires: [perp('W', 0, 0, -3)] }), 'W', 8, frame);
    expect(turn(into[0])).toBeLessThan(0);
  });

  it('are fewer when fewer are asked for, and none for a source that is not there', () => {
    expect(traceLines(s, 'W', 3, frame)).toHaveLength(3);
    expect(traceLines(s, 'Q', 8, frame)).toEqual([]);
  });
});

describe('the field lines of two wires', () => {
  const wires = (second: number) => [perp('A', -4, 0, 2), perp('B', 4, 0, second)];
  const around = (poly: Pt[]) =>
    [perp('A', -4, 0, 2), perp('B', 4, 0, 3)].filter((w) =>
      inside(poly, [w.kind === 'perp' ? w.x : 0, 0])
    );

  it('with the same current wrap round both of them, and round each alone nearer in', () => {
    const lines = closed(traceLines(scene({ wires: wires(3) }), 'A', 8, frame)).map((l) => l.pts);
    const counts = lines.map((poly) => around(poly).length);
    expect(counts).toContain(1);
    expect(counts).toContain(2);
  });

  it('with opposite currents only ever close round one wire, and crowd between them', () => {
    const lines = traceLines(scene({ wires: wires(-3) }), 'A', 8, frame);
    const loops = closed(lines).map((l) => l.pts);
    expect(loops.length).toBeGreaterThan(2);
    for (const poly of loops) expect(around(poly)).toHaveLength(1);
    const towards = Math.max(...loops.map((poly) => Math.max(...poly.map((p) => p[0]))));
    const away = Math.min(...loops.map((poly) => Math.min(...poly.map((p) => p[0]))));
    expect(towards - -4).toBeLessThan(-4 - away);
  });

  it('in the earth field wrap close to the wire and pass by further out', () => {
    const s = scene({ wires: [perp('W', 0, 0, 10)], uniforms: [{ id: 'e', B: [2e-5, 0, 0] }] });
    const lines = traceLines(s, 'W', 8, frame);
    expect(closed(lines).length).toBeGreaterThan(2);
    expect(lines.some((l) => !l.closed)).toBe(true);
    const flowing = lines.find((l) => !l.closed && l.pts[0][0] < -9)!;
    expect(flowing.pts[flowing.pts.length - 1][0]).toBeGreaterThan(9);
  });
});

describe('the field lines of a bar magnet', () => {
  const bar = { id: 'M', x1: -2, y1: 0, x2: 2, y2: 0, m: 1 };
  const s = scene({ bars: [bar] });
  const wide: Frame = { x0: -30, y0: -20, x1: 30, y1: 20 };
  const lines = traceLines(s, 'M', 8, wide);

  it('leave the N end, outside the bar', () => {
    expect(lines.length).toBeGreaterThan(4);
    for (const line of lines) {
      const [x, y] = line.pts[0];
      expect(inBar(bar, x, y)).toBe(false);
      expect(Math.hypot(x + 2, y)).toBeLessThan(1.8);
      expect(x).toBeLessThan(0);
    }
  });

  it('end on the S end, unless they leave the frame first', () => {
    const ends = lines.map((l) => l.pts[l.pts.length - 1]);
    const atS = ends.filter(([x, y]) => x > 0 && Math.hypot(x - 2, y) < 1.2);
    const gone = ends.filter(([x, y]) => Math.abs(x) >= 30 - 1e-9 || Math.abs(y) >= 20 - 1e-9);
    expect(atS.length).toBeGreaterThanOrEqual(6);
    expect(atS.length + gone.length).toBe(lines.length);
  });

  it('never cross the bar', () => {
    for (const line of lines)
      for (const [x, y] of line.pts.slice(1, -1)) expect(inBar(bar, x, y)).toBe(false);
  });
});

describe('the work a drag costs', () => {
  const crowded = scene({
    wires: [perp('A', -4, 0, 2), perp('B', 4, 0, 3), perp('C', 0, 3, -1)],
    bars: [{ id: 'M', x1: -6, y1: -4, x2: -2, y2: -4, m: 1 }],
    uniforms: [{ id: 'e', B: [2e-5, 0, 0] }],
  });

  it('is held to the step budget it is given, however many lines are asked for', () => {
    const budget = { left: 200 };
    const lines = traceLines(crowded, 'A', 24, frame, budget);
    expect(budget.left).toBeGreaterThanOrEqual(0);
    const steps = lines.reduce((n, l) => n + l.pts.length, 0);
    expect(steps).toBeLessThanOrEqual(200 + 2 * lines.length);
    expect(lines.length).toBeLessThan(24);
  });

  it('is held to the default budget a line at a time too', () => {
    const budget = { left: MAX_TOTAL_STEPS };
    for (const id of ['A', 'B', 'C', 'M']) traceLines(crowded, id, 24, frame, budget);
    expect(MAX_TOTAL_STEPS - budget.left).toBeLessThanOrEqual(MAX_TOTAL_STEPS);
    for (const line of traceLines(crowded, 'A', 24, frame))
      expect(line.pts.length).toBeLessThanOrEqual(2 * MAX_LINE_STEPS + 2);
  });
});
