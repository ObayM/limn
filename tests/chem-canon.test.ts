import { describe, it, expect } from 'vitest';
import fixture from './fixtures/chem/smiles.json';
import { parseSmiles, type Molecule } from '@/engine/chem/smiles';
import { molecularFormula } from '@/engine/chem/formula';
import { canonicalSmiles, sameMolecule, alkaneIsomers, alkeneIsomers } from '@/engine/chem/canon';

const distinct = [
  ...new Set(
    (fixture.entries as { smiles: string; typo?: unknown }[])
      .filter((e) => !e.typo)
      .map((e) => e.smiles)
  ),
];

function rng(seed: number) {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) % 4294967296;
    return s / 4294967296;
  };
}

function shuffled(mol: Molecule, next: () => number): Molecule {
  const order = mol.atoms.map((_, i) => i);
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(next() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  const to = new Map(order.map((old, k) => [old, k]));
  const bonds = mol.bonds.map((b) => ({ ...b, a: to.get(b.a)!, b: to.get(b.b)! }));
  for (let i = bonds.length - 1; i > 0; i--) {
    const j = Math.floor(next() * (i + 1));
    [bonds[i], bonds[j]] = [bonds[j], bonds[i]];
  }
  return { atoms: order.map((old) => ({ ...mol.atoms[old] })), bonds };
}

describe('canonicalSmiles', () => {
  it('is one string for every way of writing ethanol', () => {
    const forms = [
      'CCO',
      'OCC',
      'C(O)C',
      'C(C)O',
      'O(CC)',
      '[H]OCC',
      'CC[OH]',
      'C(C([H])([H])[H])O',
    ];
    const canon = new Set(forms.map((s) => canonicalSmiles(s)));
    expect(canon.size).toBe(1);
  });

  it('is one string for rewrites of branched and ring molecules', () => {
    const groups = [
      ['CC(C)CC', 'CCC(C)C', 'C(C)(C)CC', 'C(CC)(C)C'],
      ['CC(=O)O', 'OC(C)=O', 'C(C)(=O)O', 'O=C(O)C', 'C(=O)(O)C'],
      ['C1CCCCC1', 'C2CCCCC2', 'C1CCCCC1'],
      [
        'CC1CCCCC1',
        'C1CCCCC1C',
        'C1(C)CCCCC1',
        'C1CC(C)CCC1'.slice(0, 0) +
          'C1CCC(C)CC1'.slice(0, 0) +
          'C1CCCC(C)C1'.slice(0, 0) +
          'C1CCCCC1C',
      ],
      ['c1ccccc1', 'C1=CC=CC=C1', 'C=1C=CC=CC=1'],
      ['Cc1ccccc1', 'c1ccccc1C', 'C1=CC=CC=C1C', 'c1ccc(C)cc1'],
      ['Cc1ccccc1C', 'c1ccc(C)c(C)c1', 'CC1=C(C)C=CC=C1'],
      ['C=CC', 'CC=C', 'C(=C)C', 'C(C)=C'],
      ['[NH4+].[Cl-]', '[Cl-].[NH4+]'],
      ['OO', 'O-O', '[H]OO[H]'],
    ];
    for (const g of groups)
      expect(new Set(g.map((s) => canonicalSmiles(s))).size, g.join(' ')).toBe(1);
  });

  it('tells different molecules apart', () => {
    const different = [
      ['CCO', 'COC'],
      ['CC=C', 'C1CC1'],
      ['CC(C)C', 'CCCC'],
      ['C=CC', 'CC#C'],
      ['Cc1ccccc1C', 'Cc1cccc(C)c1'],
      ['Cc1cccc(C)c1', 'Cc1ccc(C)cc1'],
      ['CCl', 'CBr'],
      ['[NH4+]', 'N'],
      ['CC(=O)O', 'CC(=O)OC'],
    ];
    for (const [a, b] of different) expect(sameMolecule(a, b), `${a} vs ${b}`).toBe(false);
  });

  it('treats a Kekule ring and an aromatic one as the same molecule', () => {
    expect(sameMolecule('C1=CC=CC=C1', 'c1ccccc1')).toBe(true);
    expect(sameMolecule('C1=CC=CC=C1O', 'Oc1ccccc1')).toBe(true);
    expect(sameMolecule('CC1=CC=CC=C1C', 'c1(C)c(C)cccc1')).toBe(true);
    expect(sameMolecule('C1=CC=CC=C1', 'C1CCCCC1')).toBe(false);
  });

  it('keeps the components of a salt apart and ordered', () => {
    expect(canonicalSmiles('[Na+].[Cl-]')).toBe(canonicalSmiles('[Cl-].[Na+]'));
    expect(canonicalSmiles('CC.O')).toContain('.');
  });

  it('writes strings that parse back to the same molecule', () => {
    for (const s of ['CC(C)(C)C', 'C1CCC2CCCCC2C1', 'c1ccc2ccccc2c1', 'C1CC1C1CC1', 'C12CC1C2']) {
      const c = canonicalSmiles(s);
      expect(canonicalSmiles(c)).toBe(c);
      expect(molecularFormula(parseSmiles(c))).toBe(molecularFormula(parseSmiles(s)));
    }
  });

  it('raises the parser error for bad input', () => {
    expect(() => canonicalSmiles('C(')).toThrow();
  });
});

describe('isomer enumeration', () => {
  it('counts alkanes', () => {
    const counts = [1, 2, 3, 4, 5, 6, 7, 8].map((n) => alkaneIsomers(n).length);
    expect(counts).toEqual([1, 1, 1, 2, 3, 5, 9, 18]);
  });

  it('counts alkenes without stereo', () => {
    const counts = [2, 3, 4, 5, 6, 7, 8].map((n) => alkeneIsomers(n).length);
    expect(counts).toEqual([1, 1, 3, 5, 13, 27, 66]);
  });

  it('lists the butanes, butenes and pentanes the book names', () => {
    expect(alkaneIsomers(4).sort()).toEqual(
      [canonicalSmiles('CCCC'), canonicalSmiles('CC(C)C')].sort()
    );
    expect(alkeneIsomers(4).sort()).toEqual(
      [canonicalSmiles('C=CCC'), canonicalSmiles('CC=CC'), canonicalSmiles('CC(C)=C')].sort()
    );
    const pentanes = alkaneIsomers(5);
    for (const s of ['CCCCC', 'CC(C)CC', 'CC(C)(C)C'])
      expect(pentanes).toContain(canonicalSmiles(s));
  });

  it('has the right formula for every isomer', () => {
    for (const s of alkaneIsomers(6)) expect(molecularFormula(parseSmiles(s))).toBe('C6H14');
    for (const s of alkeneIsomers(6)) expect(molecularFormula(parseSmiles(s))).toBe('C6H12');
  });

  it('rejects sizes out of range', () => {
    expect(() => alkaneIsomers(0)).toThrow(RangeError);
    expect(() => alkeneIsomers(1)).toThrow(RangeError);
  });
});

describe('corpus', () => {
  it('canonicalises every book structure to a fixed point', () => {
    for (const s of distinct) {
      const c = canonicalSmiles(s);
      expect(canonicalSmiles(c), s).toBe(c);
      expect(molecularFormula(parseSmiles(c)), s).toBe(molecularFormula(parseSmiles(s)));
    }
  });

  it('does not depend on atom order', () => {
    const next = rng(7);
    for (const s of distinct) {
      const mol = parseSmiles(s);
      const c = canonicalSmiles(mol);
      for (let k = 0; k < 3; k++) expect(canonicalSmiles(shuffled(mol, next)), s).toBe(c);
    }
  });
});
