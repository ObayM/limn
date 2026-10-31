import { describe, it, expect } from 'vitest';
import fixture from './fixtures/chem/smiles.json';
import { layout3d, bondLength, type Layout3, type V3 } from '@/engine/chem/layout3d';

const distinct = [
  ...new Set(
    (fixture.entries as { smiles: string; typo?: unknown }[])
      .filter((e) => !e.typo)
      .map((e) => e.smiles)
  ),
];

const at = (l: Layout3, i: number): V3 => [l.atoms[i].x, l.atoms[i].y, l.atoms[i].z];
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const norm = (a: V3) => Math.hypot(...a);
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V3, b: V3): V3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const distance = (l: Layout3, i: number, j: number) => norm(sub(at(l, i), at(l, j)));
const angle = (l: Layout3, a: number, b: number, c: number) => {
  const u = sub(at(l, a), at(l, b));
  const v = sub(at(l, c), at(l, b));
  return (Math.acos(dot(u, v) / (norm(u) * norm(v))) * 180) / Math.PI;
};
const neighbors = (l: Layout3, i: number) =>
  l.bonds.flatMap((b) => (b.a === i ? [b.b] : b.b === i ? [b.a] : []));

describe('layout3d', () => {
  it('puts the four hydrogens of methane at 109.47 degrees from each other', () => {
    const l = layout3d('C');
    expect(l.atoms).toHaveLength(5);
    for (let i = 1; i <= 4; i++)
      for (let j = i + 1; j <= 4; j++) expect(angle(l, i, 0, j)).toBeCloseTo(109.47, 1);
    for (let i = 1; i <= 4; i++) expect(distance(l, 0, i)).toBeCloseTo(1.09, 6);
  });

  it('keeps ethene flat with 120 degree angles', () => {
    const l = layout3d('C=C');
    expect(l.atoms).toHaveLength(6);
    const [a, b, c] = [at(l, 0), at(l, 1), at(l, 2)];
    const normal = cross(sub(b, a), sub(c, a));
    for (let i = 3; i < 6; i++) expect(dot(sub(at(l, i), a), normal)).toBeCloseTo(0, 6);
    for (const h of neighbors(l, 0).filter((x) => x !== 1))
      expect(angle(l, h, 0, 1)).toBeCloseTo(120, 4);
    const hs0 = neighbors(l, 0).filter((x) => x !== 1);
    expect(angle(l, hs0[0], 0, hs0[1])).toBeCloseTo(120, 4);
    expect(distance(l, 0, 1)).toBeCloseTo(1.34, 6);
  });

  it('keeps ethyne linear', () => {
    const l = layout3d('C#C');
    expect(angle(l, 2, 0, 1)).toBeCloseTo(180, 4);
    expect(angle(l, 0, 1, 3)).toBeCloseTo(180, 4);
    expect(distance(l, 0, 1)).toBeCloseTo(1.2, 6);
  });

  it('bends water to 105 degrees', () => {
    const l = layout3d('O');
    expect(angle(l, 1, 0, 2)).toBeCloseTo(105, 4);
    expect(distance(l, 0, 1)).toBeCloseTo(0.96, 6);
  });

  it('staggers ethane and zigzags butane', () => {
    const e = layout3d('CC');
    const dih = (l: Layout3, a: number, b: number, c: number, d: number) => {
      const b1 = sub(at(l, b), at(l, a));
      const b2 = sub(at(l, c), at(l, b));
      const b3 = sub(at(l, d), at(l, c));
      const n1 = cross(b1, b2);
      const n2 = cross(b2, b3);
      const m = cross(n1, [b2[0] / norm(b2), b2[1] / norm(b2), b2[2] / norm(b2)]);
      return (Math.atan2(dot(m, n2), dot(n1, n2)) * 180) / Math.PI;
    };
    const hOnA = neighbors(e, 0).filter((x) => x !== 1);
    const hOnB = neighbors(e, 1).filter((x) => x !== 0);
    const angles = hOnB.map((h) => Math.abs(dih(e, hOnA[0], 0, 1, h)));
    angles.sort((p, q) => p - q);
    expect(angles[0]).toBeCloseTo(60, 3);
    expect(angles[1]).toBeCloseTo(60, 3);
    expect(angles[2]).toBeCloseTo(180, 3);
    const b = layout3d('CCCC');
    expect(Math.abs(dih(b, 0, 1, 2, 3))).toBeCloseTo(180, 3);
    expect(angle(b, 0, 1, 2)).toBeCloseTo(109.47, 1);
  });

  it('gives equal bonds equal lengths', () => {
    const l = layout3d('CC(C)CCl');
    const lengths = new Map<string, number[]>();
    for (const b of l.bonds) {
      const key = [l.atoms[b.a].el, l.atoms[b.b].el, b.order].sort().join();
      lengths.set(key, [...(lengths.get(key) ?? []), distance(l, b.a, b.b)]);
    }
    for (const list of lengths.values()) list.forEach((d) => expect(d).toBeCloseTo(list[0], 6));
    expect(bondLength('C', 'Cl', 1)).toBe(1.77);
    expect(bondLength('Cl', 'C', 1)).toBe(1.77);
  });

  it('lays benzene flat as a regular hexagon with radial hydrogens', () => {
    const l = layout3d('c1ccccc1');
    const ring = [0, 1, 2, 3, 4, 5];
    for (let k = 0; k < 6; k++) {
      expect(distance(l, ring[k], ring[(k + 1) % 6])).toBeCloseTo(1.4, 6);
      expect(angle(l, ring[k], ring[(k + 1) % 6], ring[(k + 2) % 6])).toBeCloseTo(120, 4);
    }
    const zs = l.atoms.map((a) => a.z);
    zs.forEach((z) => expect(z).toBeCloseTo(zs[0], 6));
    for (let h = 6; h < 12; h++) expect(distance(l, l.atoms[h].of!, h)).toBeCloseTo(1.09, 6);
  });

  it('keeps cyclohexane planar with hydrogens above and below', () => {
    const l = layout3d('C1CCCCC1');
    const ringZ = l.atoms.slice(0, 6).map((a) => a.z);
    ringZ.forEach((z) => expect(z).toBeCloseTo(ringZ[0], 6));
    const up = l.atoms.slice(6).filter((a) => a.z > ringZ[0] + 0.1).length;
    expect(up).toBe(6);
  });

  it('keeps a substituent in the plane of its aromatic ring', () => {
    const l = layout3d('Cc1ccccc1O');
    const plane = [at(l, 1), at(l, 2), at(l, 3)];
    const normal = cross(sub(plane[1], plane[0]), sub(plane[2], plane[0]));
    for (const i of [0, 7]) expect(dot(sub(at(l, i), plane[0]), normal)).toBeCloseTo(0, 5);
  });

  it('places the parts of a salt apart', () => {
    const l = layout3d('[Na+].[Cl-]');
    expect(distance(l, 0, 1)).toBeGreaterThan(2);
  });

  it('gives radii by element', () => {
    const l = layout3d('CCl');
    expect(l.atoms.find((a) => a.el === 'Cl')!.radius).toBeGreaterThan(
      l.atoms.find((a) => a.el === 'C')!.radius
    );
    expect(l.atoms.find((a) => a.el === 'H')!.radius).toBeLessThan(
      l.atoms.find((a) => a.el === 'C')!.radius
    );
  });
});

describe('corpus', () => {
  it('lays out every book structure with every atom placed and no overlaps', () => {
    const bad: string[] = [];
    const tight: string[] = [];
    for (const s of distinct) {
      try {
        const l = layout3d(s);
        let min = Infinity;
        const bonded = new Set(l.bonds.map((b) => b.a + ',' + b.b));
        for (let i = 0; i < l.atoms.length; i++)
          for (let j = i + 1; j < l.atoms.length; j++) {
            if (bonded.has(i + ',' + j) || bonded.has(j + ',' + i)) continue;
            min = Math.min(min, distance(l, i, j));
          }
        const finite = l.atoms.every((a) => [a.x, a.y, a.z].every(Number.isFinite));
        if (!finite || min < 0.7) bad.push(`${s} ${min.toFixed(2)}`);
        else if (min < 1.3) tight.push(s);
      } catch (e) {
        bad.push(`${s} ${(e as Error).message}`);
      }
    }
    expect(bad).toEqual([]);
    expect(tight.sort()).toEqual(
      [
        'CC(C)(C)CC(C)C',
        'CC(C)CC(C)(C)C',
        'CCC(C(C)C)C(C)C',
        'CCC(CC)C(C)(C)C',
        '*CC(C)(C)C(C)(C)C(C)(C)CC*',
        '*CC(C)(C)CC(C)(C)CC(C)(C)*',
      ].sort()
    );
  });

  it('is deterministic', () => {
    for (const s of distinct.slice(0, 40)) expect(layout3d(s)).toEqual(layout3d(s));
  });
});
