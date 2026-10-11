import { describe, it, expect } from 'vitest';
import { solveCircuit, type CircuitElement } from '@/engine/circuit/solve';

const wire = (id: string, a: string, b: string): CircuitElement => ({ id, kind: 'wire', a, b });
const res = (id: string, a: string, b: string, ohm: number): CircuitElement => ({
  id,
  kind: 'resistor',
  a,
  b,
  ohm,
});
const bat = (id: string, a: string, b: string, emf: number, rin?: number): CircuitElement => ({
  id,
  kind: 'battery',
  a,
  b,
  emf,
  rin,
});

function expectKcl(elements: CircuitElement[], I: Record<string, number>) {
  const net = new Map<string, number>();
  for (const e of elements) {
    net.set(e.a, (net.get(e.a) ?? 0) + I[e.id]);
    net.set(e.b, (net.get(e.b) ?? 0) - I[e.id]);
  }
  for (const [, total] of net) expect(total).toBeCloseTo(0, 9);
}

describe('solveCircuit', () => {
  it('drives one current round a series loop, a battery reading negative from + to -', () => {
    const els = [
      bat('B', 'p', 'n', 12),
      wire('w1', 'p', 'x'),
      res('R', 'x', 'y', 4),
      wire('w2', 'y', 'n'),
    ];
    const { V, I, short } = solveCircuit(els);
    expect(short).toBe(false);
    expect(V).toEqual({ p: 12, n: 0, x: 12, y: 0 });
    expect(I.R).toBeCloseTo(3, 12);
    expect(I.w1).toBeCloseTo(3, 12);
    expect(I.w2).toBeCloseTo(3, 12);
    expect(I.B).toBeCloseTo(-3, 12);
  });

  it('drops the terminal voltage across internal resistance', () => {
    const els = [bat('B', 'p', 'n', 12, 2), res('R', 'p', 'n', 4)];
    const { V, I } = solveCircuit(els);
    expect(I.R).toBeCloseTo(2, 12);
    expect(V.p - V.n).toBeCloseTo(8, 12);
  });

  it('splits current between parallel branches and through the wires feeding them', () => {
    const els = [
      bat('B', 'p', 'n', 6),
      wire('feed', 'p', 'j1'),
      wire('bridge', 'j1', 'j2'),
      res('R6', 'j1', 'k1', 6),
      res('R3', 'j2', 'k2', 3),
      wire('back', 'k2', 'k1'),
      wire('ret', 'k1', 'n'),
    ];
    const { I } = solveCircuit(els);
    expect(I.R6).toBeCloseTo(1, 12);
    expect(I.R3).toBeCloseTo(2, 12);
    expect(I.feed).toBeCloseTo(3, 12);
    expect(I.bridge).toBeCloseTo(2, 12);
    expect(I.back).toBeCloseTo(2, 12);
    expect(I.ret).toBeCloseTo(3, 12);
    expect(I.B).toBeCloseTo(-3, 12);
    expectKcl(els, I);
  });

  it('keeps a megaohm load exact', () => {
    const els = [bat('B', 'p', 'n', 9, 1), wire('w', 'p', 'a'), res('R', 'a', 'n', 1e6)];
    const { I } = solveCircuit(els);
    expect(9 / -I.B - 1).toBeCloseTo(1e6, 6);
    expect(I.R).toBeCloseTo(-I.B, 15);
    expect(I.w).toBeCloseTo(-I.B, 15);
  });

  it('balances a Wheatstone bridge and conserves charge in an unbalanced one', () => {
    const bridge = (r4: number) => [
      bat('B', 'p', 'n', 10),
      res('R1', 'p', 'a', 100),
      res('R2', 'a', 'n', 200),
      res('R3', 'p', 'b', 50),
      res('R4', 'b', 'n', r4),
      res('G', 'a', 'b', 10),
    ];
    expect(solveCircuit(bridge(100)).I.G).toBeCloseTo(0, 12);
    const unbalanced = bridge(300);
    const { I } = solveCircuit(unbalanced);
    expect(Math.abs(I.G)).toBeGreaterThan(1e-3);
    expectKcl(unbalanced, I);
  });

  it('stops all current at an open switch but keeps potentials on both sides', () => {
    const els: CircuitElement[] = [
      bat('B', 'p', 'n', 6),
      { id: 'S', kind: 'open', a: 'p', b: 's' },
      res('L', 's', 'n', 3),
    ];
    const { V, I } = solveCircuit(els);
    expect(I).toEqual({ B: 0, S: 0, L: 0 });
    expect(V.p).toBe(6);
    expect(V.s).toBe(0);
  });

  it('leaves a piece with no battery dead', () => {
    const els = [bat('B', 'p', 'n', 6), res('R', 'p', 'n', 2), res('F', 'u', 'v', 5)];
    const { V, I } = solveCircuit(els);
    expect(V.u).toBeNaN();
    expect(V.v).toBeNaN();
    expect(I.F).toBe(0);
    expect(I.R).toBeCloseTo(3, 12);
  });

  it('solves separate circuits each against their own battery', () => {
    const els = [
      bat('B1', 'p1', 'n1', 6),
      res('R1', 'p1', 'n1', 2),
      bat('B2', 'p2', 'n2', 9),
      res('R2', 'p2', 'n2', 3),
    ];
    const { V, I } = solveCircuit(els);
    expect(I.R1).toBeCloseTo(3, 12);
    expect(I.R2).toBeCloseTo(3, 12);
    expect(V.n1).toBe(0);
    expect(V.n2).toBe(0);
  });

  it('reports a short across an ideal battery and solves one with internal resistance', () => {
    const ideal = solveCircuit([bat('B', 'p', 'n', 6), wire('w', 'p', 'n'), res('R', 'p', 'n', 2)]);
    expect(ideal.short).toBe(true);
    expect(ideal.I.R).toBeNaN();
    const real = solveCircuit([
      bat('B', 'p', 'n', 6, 0.5),
      wire('w', 'p', 'n'),
      res('R', 'p', 'n', 2),
    ]);
    expect(real.short).toBe(false);
    expect(real.I.w).toBeCloseTo(12, 12);
    expect(real.I.R).toBe(0);
  });

  it('treats 0 ohm as a wire and an infinite or broken value as open', () => {
    const rheostat = solveCircuit([
      bat('B', 'p', 'n', 6),
      res('Rh', 'p', 'a', 0),
      res('R', 'a', 'n', 3),
    ]);
    expect(rheostat.I.Rh).toBeCloseTo(2, 12);
    for (const ohm of [Infinity, NaN, -4]) {
      const { I } = solveCircuit([
        bat('B', 'p', 'n', 6),
        res('X', 'p', 'a', ohm),
        res('R', 'a', 'n', 3),
      ]);
      expect(I.X).toBe(0);
      expect(I.R).toBe(0);
    }
  });

  it('shares current equally between wires in parallel', () => {
    const els = [
      bat('B', 'p', 'n', 10),
      wire('w1', 'p', 'a'),
      wire('w2', 'p', 'a'),
      res('R', 'a', 'n', 5),
    ];
    const { I } = solveCircuit(els);
    expect(I.w1).toBeCloseTo(1, 12);
    expect(I.w2).toBeCloseTo(1, 12);
  });

  it('adds batteries in series that agree and subtracts ones that oppose', () => {
    const aiding = solveCircuit([
      bat('B1', 'p', 'm', 6),
      bat('B2', 'm', 'n', 3),
      res('R', 'p', 'n', 3),
    ]);
    expect(aiding.I.R).toBeCloseTo(3, 12);
    const opposing = solveCircuit([
      bat('B1', 'p', 'm', 6),
      bat('B2', 'n', 'm', 3),
      res('R', 'p', 'n', 3),
    ]);
    expect(opposing.I.R).toBeCloseTo(1, 12);
  });
});
