import { describe, it, expect } from 'vitest';
import fixture from './fixtures/chem/smiles.json';
import {
  layout2d,
  layoutIssues,
  LayoutError,
  type Layout,
  type View,
} from '@/engine/chem/layout2d';

const distinct = [
  ...new Set(
    (fixture.entries as { smiles: string; typo?: unknown }[])
      .filter((e) => !e.typo)
      .map((e) => e.smiles)
  ),
];

const bondLengths = (l: Layout) =>
  l.bonds.map((b) => Math.hypot(l.atoms[b.a].x - l.atoms[b.b].x, l.atoms[b.a].y - l.atoms[b.b].y));

const angleAt = (l: Layout, a: number, b: number, c: number) => {
  const v1 = [l.atoms[a].x - l.atoms[b].x, l.atoms[a].y - l.atoms[b].y];
  const v2 = [l.atoms[c].x - l.atoms[b].x, l.atoms[c].y - l.atoms[b].y];
  const cos = (v1[0] * v2[0] + v1[1] * v2[1]) / (Math.hypot(...v1) * Math.hypot(...v2));
  return (Math.acos(cos) * 180) / Math.PI;
};

describe('skeletal view', () => {
  it('zigzags a chain at 120 degrees with unit bonds and no carbon labels', () => {
    const l = layout2d('CCCCCC', 'skeletal');
    bondLengths(l).forEach((d) => expect(d).toBeCloseTo(1, 6));
    for (let i = 0; i + 2 < 6; i++) expect(angleAt(l, i, i + 1, i + 2)).toBeCloseTo(120, 4);
    expect(l.atoms.every((a) => a.label === null)).toBe(true);
    expect(l.hydrogens).toEqual([]);
    const ys = l.atoms.map((a) => a.y);
    expect(new Set(ys.map((y) => y.toFixed(3))).size).toBe(2);
  });

  it('labels heteroatoms with their hydrogens', () => {
    const l = layout2d('CC(=O)O', 'skeletal');
    expect(l.atoms.map((a) => a.label)).toEqual([null, null, 'O', 'OH']);
    expect(layout2d('CCN', 'skeletal').atoms[2].label).toBe('NH2');
    expect(layout2d('CCCl', 'skeletal').atoms[2].label).toBe('Cl');
    expect(layout2d('C', 'skeletal').atoms[0].label).toBe('CH4');
    expect(layout2d('[NH4+]', 'skeletal').atoms[0].label).toBe('NH4+');
  });

  it('draws a triple bond straight', () => {
    const l = layout2d('CC#CC', 'skeletal');
    expect(angleAt(l, 0, 1, 2)).toBeCloseTo(180, 4);
    expect(angleAt(l, 1, 2, 3)).toBeCloseTo(180, 4);
  });

  it('draws rings as regular polygons', () => {
    for (const [smiles, n] of [
      ['C1CC1', 3],
      ['C1CCC1', 4],
      ['C1CCCC1', 5],
      ['C1CCCCC1', 6],
    ] as const) {
      const l = layout2d(smiles, 'skeletal');
      bondLengths(l).forEach((d) => expect(d).toBeCloseTo(1, 6));
      expect(l.rings).toHaveLength(1);
      expect(l.rings[0].atoms).toHaveLength(n);
      const interior = ((n - 2) * 180) / n;
      expect(angleAt(l, l.rings[0].atoms[0], l.rings[0].atoms[1], l.rings[0].atoms[2])).toBeCloseTo(
        interior,
        4
      );
    }
  });

  it('flags benzene for an inner circle, or draws Kekule bonds on request', () => {
    const a = layout2d('c1ccccc1', 'skeletal');
    expect(a.rings[0].circle).toBe(true);
    expect(a.bonds.every((b) => b.aromatic)).toBe(true);
    const k = layout2d('c1ccccc1', 'skeletal', { aromatic: 'kekule' });
    expect(k.rings[0].circle).toBe(false);
    expect(k.bonds.map((b) => b.order).sort()).toEqual([1, 1, 1, 2, 2, 2]);
    expect(k.bonds.every((b) => !b.aromatic)).toBe(true);
    expect(layout2d('C1=CC=CC=C1', 'skeletal').rings[0].circle).toBe(false);
  });

  it('fuses rings along a shared bond', () => {
    const l = layout2d('c1ccc2ccccc2c1', 'skeletal');
    expect(l.rings).toHaveLength(2);
    bondLengths(l).forEach((d) => expect(d).toBeCloseTo(1, 6));
    expect(layoutIssues(l).minDistance).toBeGreaterThan(0.99);
  });

  it('refuses spiro and bridged rings with a LayoutError', () => {
    expect(() => layout2d('C1CCC2(C1)CCCC2', 'skeletal')).toThrow(LayoutError);
    expect(() => layout2d('C1CC2CCC1C2', 'skeletal')).toThrow(LayoutError);
  });

  it('puts the parts of a salt side by side', () => {
    const l = layout2d('[Na+].[Cl-]', 'skeletal');
    expect(l.atoms[1].x - l.atoms[0].x).toBeGreaterThan(1);
  });
});

describe('condensed view', () => {
  it('writes CHn groups on a horizontal main chain', () => {
    const l = layout2d('CCCC', 'condensed');
    expect(l.atoms.map((a) => a.label)).toEqual(['CH3', 'CH2', 'CH2', 'CH3']);
    expect(new Set(l.atoms.map((a) => a.y)).size).toBe(1);
    expect(l.atoms.map((a) => a.x)).toEqual([0, 1, 2, 3]);
  });

  it('hangs branches above and below the line', () => {
    const l = layout2d('CC(C)(C)CC(O)C', 'condensed');
    const main = new Set(l.atoms.map((a) => a.y));
    expect(main.size).toBeGreaterThan(1);
    bondLengths(l).forEach((d) => expect(d).toBeCloseTo(1, 6));
    const xs = l.atoms.map((a) => a.x);
    expect(Math.max(...xs) - Math.min(...xs)).toBeGreaterThanOrEqual(4);
    const bonded = l.bonds.every(
      (b) => l.atoms[b.a].x === l.atoms[b.b].x || l.atoms[b.a].y === l.atoms[b.b].y
    );
    expect(bonded).toBe(true);
  });

  it('keeps ring carbons unlabelled and chain groups labelled', () => {
    const l = layout2d('CC1CCCCC1', 'condensed');
    expect(l.atoms.map((a) => a.label)).toEqual(['CH3', ...Array(6).fill(null)]);
  });
});

describe('full view', () => {
  it('draws every hydrogen on a 90 degree grid', () => {
    const l = layout2d('CCO', 'full');
    expect(l.hydrogens).toHaveLength(6);
    expect(l.atoms.map((a) => a.label)).toEqual(['C', 'C', 'O']);
    for (const h of l.hydrogens) {
      const owner = l.atoms[h.of];
      expect(Math.hypot(h.x - owner.x, h.y - owner.y)).toBeCloseTo(1, 6);
      expect(h.x === owner.x || h.y === owner.y).toBe(true);
    }
    expect(layoutIssues(l).minDistance).toBeGreaterThanOrEqual(0.99);
    expect(layoutIssues(l).crossings).toEqual([]);
  });

  it('gives each atom as many hydrogens as the molecule says', () => {
    for (const s of ['CC(C)C', 'C=CC', 'CC#C', 'CC(=O)O', 'ClCCBr']) {
      const l = layout2d(s, 'full');
      l.molecule.atoms.forEach((a, i) =>
        expect(l.hydrogens.filter((h) => h.of === i)).toHaveLength(a.h)
      );
    }
  });

  it('spreads out when neighbouring branches crowd the hydrogens', () => {
    const l = layout2d('CC(C)C(C)C', 'full');
    expect(l.conflicts).toBe(0);
    expect(layoutIssues(l).minDistance).toBeGreaterThanOrEqual(0.99);
  });

  it('fans hydrogens around a ring', () => {
    const l = layout2d('C1CCCCC1', 'full');
    expect(l.hydrogens).toHaveLength(12);
    expect(layoutIssues(l).minDistance).toBeGreaterThan(0.6);
  });
});

describe('corpus', () => {
  const run = (view: View) =>
    distinct.map((s) => {
      try {
        const l = layout2d(s, view);
        return { s, l, issues: layoutIssues(l), error: null as string | null };
      } catch (e) {
        return { s, l: null, issues: null, error: (e as Error).message };
      }
    });

  it('lays out every book structure in every view', () => {
    for (const view of ['full', 'condensed', 'skeletal'] as View[]) {
      const bad = run(view).filter((r) => r.error);
      expect(
        bad.map((r) => r.s + ': ' + r.error),
        view
      ).toEqual([]);
    }
  });

  it('has no crossing bonds in any view', () => {
    for (const view of ['full', 'condensed', 'skeletal'] as View[]) {
      const bad = run(view).filter((r) => r.issues!.crossings.length > 0);
      expect(
        bad.map((r) => r.s),
        view
      ).toEqual([]);
    }
  });

  it('keeps atoms apart: condensed at 1, skeletal at 0.75, full with one tight polymer', () => {
    for (const view of ['condensed', 'skeletal'] as View[]) {
      const bad = run(view).filter(
        (r) => r.issues!.minDistance < (view === 'condensed' ? 0.99 : 0.75) || r.l!.conflicts > 0
      );
      expect(
        bad.map((r) => r.s),
        view
      ).toEqual([]);
    }
    const tight = run('full').filter((r) => r.issues!.minDistance < 0.55 || r.l!.conflicts > 0);
    expect(tight.map((r) => r.s).sort()).toEqual(['*C(c1ccccc1)CC(c2ccccc2)CC(c3ccccc3)C*']);
  });

  it('is deterministic', () => {
    for (const s of distinct.slice(0, 60)) expect(layout2d(s, 'full')).toEqual(layout2d(s, 'full'));
  });
});
