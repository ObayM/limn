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
  const pole: Pt = [-2 + 0.12 * 4, 0];
  const s = scene({ bars: [bar] });
  const wide: Frame = { x0: -30, y0: -20, x1: 30, y1: 20 };
  const lines = traceLines(s, 'M', 12, wide);
  const crossing = (ls: FieldLine[], c: Pt, r: number) =>
    ls.filter((l) =>
      l.pts.some((p, i) => {
        const q = l.pts[i + 1];
        return (
          q &&
          (Math.hypot(p[0] - c[0], p[1] - c[1]) - r) * (Math.hypot(q[0] - c[0], q[1] - c[1]) - r) <=
            0
        );
      })
    ).length;

  it('leave the N end, most of them starting within a pole radius of it', () => {
    expect(lines.length).toBeGreaterThanOrEqual(10);
    const near = lines.filter((l) => Math.hypot(l.pts[0][0] - pole[0], l.pts[0][1] - pole[1]) < 1);
    expect(near.length).toBeGreaterThanOrEqual(lines.length / 2);
    const ahead = lines.filter((l) => Math.min(...l.pts.map((p) => p[0])) < -2.5);
    expect(ahead.length).toBeGreaterThanOrEqual(lines.length / 3);
  });

  it('end on the S end, or go off the frame, and nowhere else', () => {
    const ends = lines.map((l) => l.pts[l.pts.length - 1]);
    const atS = ends.filter(([x, y]) => inBar(bar, x, y));
    const gone = ends.filter(([x, y]) => Math.abs(x) >= 30 - 1e-9 || Math.abs(y) >= 20 - 1e-9);
    expect(atS.length).toBeGreaterThanOrEqual(4);
    expect(gone.length).toBeGreaterThanOrEqual(1);
    expect(atS.length + gone.length).toBe(lines.length);
  });

  it('are denser at a pole than at the same distance from the middle of the side', () => {
    const side: Pt = [0, 0.28 * 4 * 0.5];
    for (const r of [0.6, 1.5])
      expect(crossing(lines, pole, r)).toBeGreaterThan(crossing(lines, side, r));
  });

  it('are spread by the angle they leave at, so the outer ones reach far out', () => {
    const far = lines.filter((l) => Math.max(...l.pts.map((p) => Math.hypot(p[0], p[1]))) > 8);
    expect(far.length).toBeGreaterThanOrEqual(2);
  });

  it('never cross the bar', () => {
    for (const line of lines)
      for (const [x, y] of line.pts.slice(1, -1)) expect(inBar(bar, x, y)).toBe(false);
  });

  it('with the N end of one facing the S end of the other run straight across the gap', () => {
    const pair = scene({
      bars: [
        { id: 'A', x1: -6, y1: 0, x2: -2, y2: 0, m: 1 },
        { id: 'B', x1: 2, y1: 0, x2: 6, y2: 0, m: 1 },
      ],
    });
    const across = traceLines(pair, 'B', 12, wide).filter((l) => {
      const [x, y] = l.pts[l.pts.length - 1];
      return x < -1.9 && Math.abs(y) < 1;
    });
    expect(across.length).toBeGreaterThanOrEqual(3);
    const axial = across.filter((l) =>
      l.pts.some((p) => Math.abs(p[0]) < 0.3 && Math.abs(p[1]) < 0.05)
    );
    expect(axial.length).toBeGreaterThanOrEqual(1);
  });

  it('with like poles facing bend away and never cross the neutral point between them', () => {
    const pair = scene({
      bars: [
        { id: 'A', x1: -2, y1: 0, x2: -6, y2: 0, m: 1 },
        { id: 'B', x1: 2, y1: 0, x2: 6, y2: 0, m: 1 },
      ],
    });
    const out = traceLines(pair, 'A', 12, wide);
    expect(out.length).toBeGreaterThanOrEqual(6);
    for (const l of out) for (const [x] of l.pts) expect(x).toBeLessThan(0.05);
    const bent = out.filter((l) => Math.max(...l.pts.map((p) => Math.abs(p[1]))) > 5);
    expect(bent.length).toBeGreaterThanOrEqual(3);
    const ahead = out.filter((l) => l.pts.some((p) => p[0] > -1));
    expect(ahead.length).toBeGreaterThanOrEqual(3);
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
