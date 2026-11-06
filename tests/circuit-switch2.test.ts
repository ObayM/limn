import { describe, it, expect } from 'vitest';
import { compile } from '@/engine/lang';
import { sceneSchema } from '@/engine/ir/schema';
import { solveScene } from '@/engine/circuit/scene';
import { heightScene } from '@/engine/circuit/height';

const circuit = (body: string) =>
  compile(`scene circuit {\n  x: [-1, 9]\n  y: [-2, 6]\n${body}\n}`);

const TWO_WAY = (to = 'k') => `  bool k = false
  battery B = (0, 0) -> (0, 4) { emf: 12 }
  wire (0, 4) -> (3, 4)
  switch2 S = (6, 5) -> (3, 4) -> (6, 3) { to: ${to} }
  lamp L1 = (6, 5) -> (8, 5) { ohm: 6 }
  lamp L2 = (6, 3) -> (8, 3) { ohm: 12 }
  wire (8, 5) -> (8, 3)
  wire (8, 3) -> (8, 0) -> (0, 0)`;

describe('switch2', () => {
  it('compiles a three-point path with the pivot in the middle', () => {
    const ir = circuit(TWO_WAY());
    expect(sceneSchema.safeParse(ir).success).toBe(true);
    const part = ir.objects.find((o) => o.type === 'part' && o.kind === 'switch2');
    expect(part).toMatchObject({ id: 'S', from: [3, 4], to: [6, 5], to2: [6, 3], bind: 'k' });
  });

  it('puts the current through the lever on the first throw when to: is false', () => {
    const { scope } = solveScene(circuit(TWO_WAY()).objects, { k: false });
    expect(scope.I_L1).toBe(2);
    expect(scope.I_L2).toBe(0);
    expect(scope.I_S).toBe(2);
    expect(scope.Req).toBe(6);
  });

  it('moves it to the last throw when to: is true', () => {
    const { scope } = solveScene(circuit(TWO_WAY()).objects, { k: true });
    expect(scope.I_L1).toBe(0);
    expect(scope.I_L2).toBe(1);
    expect(scope.I_S).toBe(1);
    expect(scope.Req).toBe(12);
  });

  it('gives only a current reading', () => {
    const { scope } = solveScene(circuit(TWO_WAY()).objects, { k: false });
    expect('V_S' in scope).toBe(false);
    expect('P_S' in scope).toBe(false);
  });

  it('is tappable only when to: names a bool', () => {
    const tappable = circuit(TWO_WAY()).objects.find(
      (o) => o.type === 'part' && o.kind === 'switch2'
    );
    expect(tappable).toMatchObject({ bind: 'k' });
    expect(tappable).not.toHaveProperty('thrown');
    const fixed = circuit(TWO_WAY('n > 1').replace('bool k = false', 'param n = 2')).objects.find(
      (o) => o.type === 'part' && o.kind === 'switch2'
    );
    expect(fixed).toHaveProperty('thrown');
    expect(fixed).not.toHaveProperty('bind');
  });

  it('follows an expression, and a constant', () => {
    const expr = circuit(TWO_WAY('n > 1').replace('bool k = false', 'param n = 2'));
    expect(solveScene(expr.objects, { n: 2 }).scope.I_L2).toBe(1);
    expect(solveScene(expr.objects, { n: 0 }).scope.I_L1).toBe(2);
    const fixed = circuit(TWO_WAY('true'));
    expect(solveScene(fixed.objects, {}).scope.I_L2).toBe(1);
  });

  it('needs to:', () => {
    expect(() => circuit(TWO_WAY('k').replace(' { to: k }', ''))).toThrow(/switch2 needs to:/);
  });

  it('needs three points and two different throws', () => {
    expect(() =>
      circuit(TWO_WAY().replace('(6, 5) -> (3, 4) -> (6, 3)', '(6, 5) -> (3, 4)'))
    ).toThrow(/pivot in the middle/);
    expect(() =>
      circuit(TWO_WAY().replace('(6, 5) -> (3, 4) -> (6, 3)', '(6, 5) -> (3, 4) -> (6, 5)'))
    ).toThrow(/two different throws/);
  });

  it('wants every throw and the pivot to meet something', () => {
    expect(() => circuit(TWO_WAY().replace('lamp L2 = (6, 3) -> (8, 3) { ohm: 12 }', ''))).toThrow(
      /loose end at \(6, 3\)/
    );
  });

  it('never sees its two throws on together, so a straight lever is fine', () => {
    const straight = circuit(`  bool k = false
  battery B = (0, 0) -> (0, 6) { emf: 12 }
  wire (0, 6) -> (3, 6)
  wire (3, 6) -> (3, 4)
  switch2 S = (1, 4) -> (3, 4) -> (5, 4) { to: k }
  lamp L1 = (1, 4) -> (1, 0) { ohm: 6 }
  lamp L2 = (5, 4) -> (5, 0) { ohm: 12 }
  wire (5, 0) -> (1, 0)
  wire (1, 0) -> (0, 0)`);
    expect(solveScene(straight.objects, { k: false }).scope.I_L1).toBe(2);
    expect(solveScene(straight.objects, { k: true }).scope.I_L2).toBe(1);
  });

  it('is named like any part, and ids stay unique', () => {
    expect(() => circuit(TWO_WAY().replace('lamp L1', 'lamp S'))).toThrow(
      /two parts are called "S"/
    );
  });

  it('lifts the lever to the active throw in the height view', () => {
    const ir = circuit(TWO_WAY());
    const lever = (state: boolean) => {
      const scope = { k: state };
      const solved = solveScene(ir.objects, scope);
      const { objects } = heightScene(ir.objects, solved, 12, { x: [-1, 9], y: [-2, 6] }, scope);
      return (
        objects as unknown as {
          x1: number;
          y1: number;
          x2: number;
          y2: number;
          context?: boolean;
        }[]
      ).filter((s) => !s.context && s.x1 === 3 && s.y1 === 4 && s.x2 === 6);
    };
    expect(lever(false).map((s) => s.y2)).toEqual([5]);
    expect(lever(true).map((s) => s.y2)).toEqual([3]);
  });

  describe('open:', () => {
    const OPEN = (open: string) =>
      TWO_WAY()
        .replace('bool k = false', 'bool k = false\n  bool off = false')
        .replace('{ to: k }', `{ to: k, open: ${open} }`);

    it('rests the lever on neither throw while it is true', () => {
      const ir = circuit(OPEN('off'));
      const { scope } = solveScene(ir.objects, { k: false, off: true });
      expect(scope.I_L1).toBe(0);
      expect(scope.I_L2).toBe(0);
      expect(scope.I_S).toBe(0);
      expect(scope.Req).toBe(Infinity);
      expect(solveScene(ir.objects, { k: true, off: true }).scope.I_L2).toBe(0);
    });

    it('lets to: decide again when it is false, as if open: were not there', () => {
      const ir = circuit(OPEN('off'));
      const plain = circuit(TWO_WAY());
      for (const k of [false, true])
        expect(solveScene(ir.objects, { k, off: false }).scope).toMatchObject(
          solveScene(plain.objects, { k }).scope
        );
    });

    it('takes an expression, and is still tappable for to:', () => {
      const ir = circuit(OPEN('n == 0').replace('bool off = false', 'param n = 0'));
      expect(solveScene(ir.objects, { k: false, n: 0 }).scope.I_S).toBe(0);
      expect(solveScene(ir.objects, { k: false, n: 1 }).scope.I_S).toBe(2);
      expect(ir.objects.find((o) => o.type === 'part' && o.kind === 'switch2')).toMatchObject({
        bind: 'k',
      });
    });

    it('draws no lever in the height view', () => {
      const ir = circuit(OPEN('off'));
      const scope = { k: false, off: true };
      const solved = solveScene(ir.objects, scope);
      const { objects } = heightScene(ir.objects, solved, 12, { x: [-1, 9], y: [-2, 6] }, scope);
      const segs = objects as unknown as {
        x1: number;
        y1: number;
        x2: number;
        context?: boolean;
      }[];
      expect(segs.filter((s) => !s.context && s.x1 === 3 && s.y1 === 4 && s.x2 === 6)).toEqual([]);
    });

    it('needs a value', () => {
      expect(() => circuit(OPEN('off').replace('open: off', 'open'))).toThrow(/open/);
    });
  });
});
