import { describe, it, expect } from 'vitest';
import { compile } from '@/engine/lang';
import { solveScene } from '@/engine/circuit/scene';
import { nodeKey } from '@/engine/circuit/parts';
import { heightScene, HEIGHT_SHARE } from '@/engine/circuit/height';

const ir = compile(`scene circuit {
  x: [-1, 9]
  y: [-1, 5]
  bool on = true
  battery B = (0, 0) -> (0, 4) { emf: 12 }
  resistor R1 = (0, 4) -> (4, 4) { ohm: 4 }
  resistor R2 = (4, 4) -> (8, 4) { ohm: 2 }
  wire (8, 4) -> (8, 0)
  switch S = (8, 0) -> (0, 0) { closed: on }
  voltmeter VM = (0, 4) -> (4, 4)
}`);

const build = (scope: Record<string, number | boolean | string>) => {
  const solved = solveScene(ir.objects, scope);
  return {
    solved,
    scene: heightScene(ir.objects, solved, 12, { x: [-1, 9], y: [-1, 5] }, scope),
  };
};

type Seg = {
  type: string;
  x1: number;
  y1: number;
  z1: number;
  x2: number;
  y2: number;
  z2: number;
  context?: boolean;
};
const lifted = (objects: unknown[]) =>
  (objects as Seg[]).filter((o) => o.type === 'segment3' && !o.context);

describe('the height view of a circuit', () => {
  it('raises the top of the battery to 40% of the layout width and keeps the bottom on the floor', () => {
    const { scene } = build({ on: true });
    const zs = lifted(scene.objects).flatMap((s) => [s.z1, s.z2]);
    expect(Math.max(...zs)).toBeCloseTo(HEIGHT_SHARE * 10, 9);
    expect(Math.min(...zs)).toBeCloseTo(0, 9);
    expect(scene.zDomain[1]).toBeGreaterThan(HEIGHT_SHARE * 10);
  });

  it('puts every node at z = its potential, scaled', () => {
    const { scene, solved } = build({ on: true });
    const k = (HEIGHT_SHARE * 10) / 12;
    const heights = new Map<string, number>();
    for (const s of lifted(scene.objects)) {
      heights.set(nodeKey([s.x1, s.y1]), s.z1);
      heights.set(nodeKey([s.x2, s.y2]), s.z2);
    }
    for (const pt of [
      [0, 4],
      [4, 4],
      [8, 4],
      [8, 0],
      [0, 0],
    ] as [number, number][])
      expect(heights.get(nodeKey(pt))).toBeCloseTo(k * solved.V[nodeKey(pt)], 9);
  });

  it('drops each resistor from its high end to its low end, in steps', () => {
    const { scene, solved } = build({ on: true });
    const r1 = lifted(scene.objects).filter((s) => s.y1 === 4 && s.y2 === 4 && s.x2 <= 4);
    expect(r1.length).toBeGreaterThan(1);
    const [first, last] = [r1[0], r1[r1.length - 1]];
    expect(first.z1).toBeCloseTo((solved.V[nodeKey([0, 4])] * 4) / 12, 9);
    expect(last.z2).toBeCloseTo((solved.V[nodeKey([4, 4])] * 4) / 12, 9);
    expect(first.z1).toBeGreaterThan(last.z2);
    for (let i = 1; i < r1.length; i++) expect(r1[i].z1).toBeCloseTo(r1[i - 1].z2, 9);
  });

  it('draws the battery as a vertical rise', () => {
    const { scene } = build({ on: true });
    const risers = lifted(scene.objects).filter(
      (s) => s.x1 === s.x2 && s.y1 === s.y2 && s.z1 !== s.z2
    );
    expect(risers.length).toBeGreaterThan(0);
    const bottom = Math.min(...risers.map((s) => Math.min(s.z1, s.z2)));
    const top = Math.max(...risers.map((s) => Math.max(s.z1, s.z2)));
    expect(top - bottom).toBeCloseTo(HEIGHT_SHARE * 10, 9);
  });

  it('leaves a gap at an open switch, and leaves the voltmeter out', () => {
    const closed = build({ on: true }).scene.objects;
    const open = build({ on: false }).scene.objects;
    const onSwitch = (s: Seg) => s.y1 === 0 && s.y2 === 0 && s.x1 >= 0 && s.x2 <= 8;
    expect(lifted(closed).some(onSwitch)).toBe(true);
    expect(lifted(open).some(onSwitch)).toBe(false);
    const vmFloor = (closed as unknown as Seg[]).filter((s) => s.context);
    expect(vmFloor.length).toBe(5);
  });

  it('is flat when the circuit is shorted', () => {
    const shorted = { V: {}, short: true };
    const scene = heightScene(ir.objects, shorted, 12, { x: [-1, 9], y: [-1, 5] }, { on: true });
    expect(lifted(scene.objects).every((s) => s.z1 === 0 && s.z2 === 0)).toBe(true);
  });
});
