import { describe, it, expect } from 'vitest';
import fixture from './fixtures/chem/smiles.json';
import { parseSmiles, kekulize, components, SmilesError } from '@/engine/chem/smiles';
import {
  elementCounts,
  molecularFormula,
  molarMass,
  condensed,
  condensedForms,
} from '@/engine/chem/formula';

interface Entry {
  smiles: string;
  condensed: string;
  sources: string[];
  typo?: { book: string; fixed: string; why: string };
  condensedStyle?: string;
}

const entries = fixture.entries as Entry[];

function errorOf(smiles: string): SmilesError {
  try {
    parseSmiles(smiles);
  } catch (e) {
    expect(e).toBeInstanceOf(SmilesError);
    return e as SmilesError;
  }
  throw new Error(`${smiles} parsed`);
}

const counts = (smiles: string) => elementCounts(parseSmiles(smiles));

describe('parseSmiles', () => {
  it('reads atoms, bonds and implicit hydrogens', () => {
    const m = parseSmiles('CC(=O)O');
    expect(m.atoms.map((a) => [a.el, a.h])).toEqual([
      ['C', 3],
      ['C', 0],
      ['O', 0],
      ['O', 1],
    ]);
    expect(m.bonds).toEqual([
      { a: 0, b: 1, order: 1, aromatic: false },
      { a: 1, b: 2, order: 2, aromatic: false },
      { a: 1, b: 3, order: 1, aromatic: false },
    ]);
  });

  it('fills hydrogens from the normal valence', () => {
    const h = (s: string) => parseSmiles(s).atoms.map((a) => a.h);
    expect(h('C')).toEqual([4]);
    expect(h('C#C')).toEqual([1, 1]);
    expect(h('N')).toEqual([3]);
    expect(h('O')).toEqual([2]);
    expect(h('S')).toEqual([2]);
    expect(h('CCl')).toEqual([3, 0]);
    expect(h('O=S(=O)(O)C')).toEqual([0, 0, 0, 1, 3]);
    expect(h('CN(C)C')).toEqual([3, 0, 3, 3]);
  });

  it('reads bracket atoms with charge and explicit hydrogens', () => {
    const [n] = parseSmiles('[NH4+]').atoms;
    expect(n).toMatchObject({ el: 'N', h: 4, charge: 1, bracket: true });
    expect(parseSmiles('[O-]C').atoms[0]).toMatchObject({ el: 'O', h: 0, charge: -1 });
    expect(parseSmiles('[CH3]C').atoms[0]).toMatchObject({ el: 'C', h: 3 });
    expect(parseSmiles('[Ca+2]').atoms[0].charge).toBe(2);
    expect(parseSmiles('[Fe+++]').atoms[0].charge).toBe(3);
    expect(parseSmiles('[Cl-]').atoms[0]).toMatchObject({ el: 'Cl', charge: -1 });
    expect(parseSmiles('[CH2]').atoms[0].h).toBe(2);
    expect(parseSmiles('[H]C').atoms.map((a) => a.el)).toEqual(['H', 'C']);
  });

  it('closes rings with digits and %nn', () => {
    const m = parseSmiles('C1CCCCC1');
    expect(m.bonds).toHaveLength(6);
    expect(m.bonds[5]).toMatchObject({ a: 0, b: 5 });
    const big = parseSmiles('C%10CC%10');
    expect(big.bonds).toHaveLength(3);
    const reused = parseSmiles('C1CC1C1CC1');
    expect(reused.bonds).toHaveLength(7);
    expect(parseSmiles('C=1CC1').bonds.find((b) => b.a === 0 && b.b === 2)!.order).toBe(2);
    expect(parseSmiles('C1CC=1').bonds.find((b) => b.a === 0 && b.b === 2)!.order).toBe(2);
  });

  it('knows aromatic atoms, bonds and hydrogens', () => {
    const benzene = parseSmiles('c1ccccc1');
    expect(benzene.atoms.every((a) => a.aromatic && a.h === 1)).toBe(true);
    expect(benzene.bonds.every((b) => b.aromatic && b.order === 1.5)).toBe(true);
    expect(molecularFormula(benzene)).toBe('C6H6');
    expect(molecularFormula(parseSmiles('Cc1ccccc1'))).toBe('C7H8');
    expect(molecularFormula(parseSmiles('c1ccc2ccccc2c1'))).toBe('C10H8');
    expect(molecularFormula(parseSmiles('c1ccc2cc3ccccc3cc2c1'))).toBe('C14H10');
    expect(molecularFormula(parseSmiles('c1ccncc1'))).toBe('C5H5N');
    expect(molecularFormula(parseSmiles('c1cc[nH]c1'))).toBe('C4H5N');
    expect(molecularFormula(parseSmiles('c1ccoc1'))).toBe('C4H4O');
  });

  it('keeps the bond between two rings single', () => {
    const biphenyl = parseSmiles('c1ccccc1c1ccccc1');
    const joint = biphenyl.bonds.find((b) => b.a === 5 && b.b === 6)!;
    expect(joint.aromatic).toBe(false);
    expect(joint.order).toBe(1);
    expect(molecularFormula(biphenyl)).toBe('C12H10');
    expect(molecularFormula(parseSmiles('c1ccc(cc1)-c2ccccc2'))).toBe('C12H10');
  });

  it('kekulizes aromatic rings', () => {
    const k = kekulize(parseSmiles('c1ccccc1'));
    expect(k.bonds.filter((b) => b.order === 2)).toHaveLength(3);
    expect(k.atoms.some((a) => a.aromatic)).toBe(false);
    const naph = kekulize(parseSmiles('c1ccc2ccccc2c1'));
    expect(naph.bonds.filter((b) => b.order === 2)).toHaveLength(5);
    const pyrrole = kekulize(parseSmiles('c1cc[nH]c1'));
    expect(pyrrole.bonds.filter((b) => b.order === 2)).toHaveLength(2);
    expect(kekulize(parseSmiles('CC')).bonds).toHaveLength(1);
  });

  it('keeps dot-separated parts apart', () => {
    const m = parseSmiles('[Na+].[Cl-]');
    expect(m.bonds).toHaveLength(0);
    expect(components(m)).toEqual([[0], [1]]);
    expect(molecularFormula(m)).toBe('ClNa');
    expect(molecularFormula(parseSmiles('O=C([O-])c1ccccc1.[Na+]'))).toBe('C7H5NaO2');
  });

  it('records bond direction and wildcards', () => {
    const m = parseSmiles('Br/C=C\\Br');
    expect(m.bonds[0].direction).toBe('/');
    expect(m.bonds[2].direction).toBe('\\');
    expect(parseSmiles('*CC*').atoms.map((a) => a.el)).toEqual(['*', 'C', 'C', '*']);
    expect(parseSmiles('C[*]').atoms[1]).toMatchObject({ el: '*', bracket: true });
  });

  it('says what is wrong and where', () => {
    const cases: [string, number, RegExp][] = [
      ['', 0, /Empty/],
      ['C(', 1, /never closed/],
      ['C)', 1, /no matching/],
      ['C()C', 1, /Empty branch/],
      ['C1CC', 1, /never closed/],
      ['CC=', 2, /followed by an atom/],
      ['=C', 0, /atom before/],
      ['C==C', 2, /Two bonds/],
      ['C(=)C', 2, /followed by an atom/],
      ['CXC', 1, /Unexpected "X"/],
      ['C[Xx]', 2, /Unknown element/],
      ['C[NH4+', 1, /never closed/],
      ['C[NH4+x]', 6, /Unexpected "x"/],
      ['C11', 2, /itself/],
      ['C1CC1C1', 6, /never closed/],
      ['C1CCCC(C)1', 9, /not after a branch/],
      ['C=1CC#1', 6, /disagree/],
      ['.C', 0, /Nothing before/],
      ['C.', 1, /Nothing after/],
      ['C..C', 2, /Nothing before/],
      ['C(C.C)C', 3, /inside a branch/],
      ['C%1', 1, /two digits/],
      ['[C@H](C)(F)Cl', 2, /Chirality/],
      ['[13C]', 1, /Isotopes/],
      ['C1CC1(C)C1', 9, /never closed/],
      ['(C)C', 0, /needs an atom/],
    ];
    for (const [smiles, column, message] of cases) {
      const e = errorOf(smiles);
      expect(e.message, smiles).toMatch(message);
      expect(e.column, smiles).toBe(column);
    }
  });

  it('refuses an atom with too many bonds', () => {
    const e = errorOf('CC(C)(C)(C)C');
    expect(e.message).toMatch(/more than 4 bonds/);
    expect(e.column).toBe(1);
    expect(errorOf('C#C(C)C').message).toMatch(/more than 4/);
    expect(errorOf('CF(F)C').message).toMatch(/more than 1/);
  });
});

describe('molecularFormula and molarMass', () => {
  it('writes Hill order', () => {
    const f = (s: string) => molecularFormula(parseSmiles(s));
    expect(f('CCO')).toBe('C2H6O');
    expect(f('C')).toBe('CH4');
    expect(f('O')).toBe('H2O');
    expect(f('CC(Cl)Cl')).toBe('C2H4Cl2');
    expect(f('FC(F)(F)C(Cl)Br')).toBe('C2HBrClF3');
    expect(f('O=[N+]([O-])c1ccccc1')).toBe('C6H5NO2');
    expect(f('[NH4+]')).toBe('H4N+');
    expect(f('[O-]C')).toBe('CH3O-');
    expect(f('CC(=O)O')).toBe('C2H4O2');
    expect(f('*CC')).toBe('C2H5R');
  });

  it('uses the masses the book gives', () => {
    const mass = (s: string) => molarMass(parseSmiles(s));
    expect(mass('C')).toBe(16);
    expect(mass('CCCCCC')).toBe(86);
    expect(mass('CCCCC')).toBe(72);
    expect(mass('CC')).toBe(30);
    expect(mass('ClC(Cl)Cl')).toBe(12 + 1 + 3 * 35.5);
    expect(mass('BrCCBr')).toBe(24 + 4 + 160);
    expect(mass('CC(=O)O')).toBe(60);
    expect(mass('*C')).toBeNull();
  });
});

describe('condensed', () => {
  const c = (s: string) => condensed(parseSmiles(s));

  it('writes chains the way the book does', () => {
    expect(c('C')).toBe('CH4');
    expect(c('CC')).toBe('CH3-CH3');
    expect(c('CCCC')).toBe('CH3-CH2-CH2-CH3');
    expect(c('CC(C)CC')).toBe('CH3-CH(CH3)-CH2-CH3');
    expect(c('CC(C)(C)CC')).toBe('CH3-C(CH3)2-CH2-CH3');
    expect(c('CC(Br)CC(C)C')).toBe('CH3-CH(Br)-CH2-CH(CH3)-CH3');
    expect(c('C=CC')).toBe('CH2=CH-CH3');
    expect(c('C#CCC')).toBe('CH#C-CH2-CH3');
    expect(c('CCO')).toBe('CH3-CH2-OH');
    expect(c('OCCO')).toBe('HO-CH2-CH2-OH');
    expect(c('CC(O)C')).toBe('CH3-CH(OH)-CH3');
    expect(c('CC(=O)C')).toBe('CH3-C(=O)-CH3');
  });

  it('collapses acids, aldehydes and esters', () => {
    expect(c('CC(=O)O')).toBe('CH3-COOH');
    expect(c('CC=O')).toBe('CH3-CHO');
    expect(c('O=CO')).toBe('HCOOH');
    expect(condensedForms(parseSmiles('CC(=O)OCC'))).toEqual([
      'CH3-CH2-OOC-CH3',
      'CH3-COO-CH2-CH3',
    ]);
    expect(c('CCOC=O')).toBe('CH3-CH2-OOCH');
    expect(condensedForms(parseSmiles('CCOC=O'))).toContain('HCOO-CH2-CH3');
    expect(condensedForms(parseSmiles('CCC(=O)OC'))).toContain('CH3-OOC-CH2-CH3');
  });

  it('offers every way to read a chain', () => {
    expect(condensedForms(parseSmiles('CCCl'))).toEqual(['CH3-CH2-Cl', 'Cl-CH2-CH3']);
    expect(condensedForms(parseSmiles('CCC(C)(C)C'))).toContain('CH3-CH2-C(CH3)3');
  });

  it('gives nothing for rings, salts and charged species', () => {
    expect(c('C1CC1')).toBeNull();
    expect(c('c1ccccc1')).toBeNull();
    expect(c('[Na+].[Cl-]')).toBeNull();
    expect(c('[NH4+]')).toBeNull();
    expect(c('*CC')).toBeNull();
  });
});

describe('the book corpus', () => {
  it('has the structures', () => {
    expect(entries.length).toBeGreaterThan(500);
    expect(new Set(entries.map((e) => e.smiles)).size).toBeGreaterThan(350);
  });

  it('parses every SMILES the book prints', () => {
    const failures: string[] = [];
    for (const e of entries) {
      const text = e.typo ? e.typo.fixed : e.smiles;
      try {
        parseSmiles(text);
      } catch (err) {
        failures.push(`${text}: ${(err as Error).message}`);
      }
    }
    expect(failures).toEqual([]);
  });

  it('flags the book typos instead of guessing', () => {
    const typos = entries.filter((e) => e.typo);
    expect(typos.length).toBeGreaterThan(0);
    for (const e of typos) {
      expect(e.typo!.book).toBe(e.smiles);
      expect(() => parseSmiles(e.smiles)).toThrow(SmilesError);
      expect(() => parseSmiles(e.typo!.fixed)).not.toThrow();
    }
  });

  it('has formulas that agree with the printed condensed forms', () => {
    let checked = 0;
    for (const e of entries) {
      const text = condensedElementCounts(e.condensed);
      if (!text || e.typo) continue;
      checked++;
      expect(clean(counts(e.smiles)), `${e.condensed} vs ${e.smiles}`).toEqual(clean(text));
    }
    expect(checked).toBeGreaterThan(220);
  });

  it('writes the same condensed form as the book for plain chains', () => {
    let plain = 0;
    let matched = 0;
    for (const e of entries) {
      const book = e.condensed.replace(/\s+/g, '');
      if (e.typo || !PLAIN.test(book)) continue;
      plain++;
      const forms = condensedForms(parseSmiles(e.smiles)).map(normalizeGroups);
      if (forms.includes(normalizeGroups(book))) {
        matched++;
        expect(e.condensedStyle, e.condensed).toBeUndefined();
      } else expect(e.condensedStyle, `${e.condensed} | ${forms.join(' , ')}`).toBeTruthy();
    }
    expect(plain).toBeGreaterThan(80);
    expect(matched).toBeGreaterThan(plain * 0.75);
  });
});

const ATOM = '(?:CH3|CH2|CH|C|OH|Cl|Br|F|I|COOH|CHO|COO|HO)';
const GROUP = '(?:\\((?:=O|CH3|CH2-CH3|Cl|Br|F|I|OH)\\)\\d?)';
const PLAIN = new RegExp(`^(?=.*H)${ATOM}${GROUP}*(?:[-=#]${ATOM}${GROUP}*)*$`);

function normalizeGroups(text: string): string {
  return text.replace(/(?:\([^()]*\)\d*)+/g, (run) => {
    const groups = run.match(/\([^()]*\)\d*/g) as string[];
    return groups
      .flatMap((g) => {
        const m = /^(\([^()]*\))(\d*)$/.exec(g)!;
        return Array<string>(m[2] ? parseInt(m[2], 10) : 1).fill(m[1]);
      })
      .sort()
      .join('');
  });
}

function clean(c: Record<string, number>) {
  return Object.fromEntries(Object.entries(c).filter(([el, n]) => n > 0 && el !== '*'));
}

function condensedElementCounts(raw: string): Record<string, number> | null {
  const text = raw
    .replace(/\\mathrm\{([^}]*)\}/g, '$1')
    .replace(/_\{([^}]*)\}/g, '$1')
    .replace(/[$_{}\s]/g, '');
  if (!/^[A-Za-z0-9()=#-]+$/.test(text)) return null;
  if (/\(\d+\)|[*]|cis|R|^[cn]|\([A-Za-z]\)\d?-|^H-|-H$|(^|[-=#])C-/.test(text)) return null;
  if (!/H/.test(text)) return null;
  let i = 0;
  const read = (): Record<string, number> => {
    const out: Record<string, number> = {};
    while (i < text.length && text[i] !== ')') {
      if (text[i] === '(') {
        i++;
        const inner = read();
        i++;
        const m = /^\d+/.exec(text.slice(i));
        if (m) i += m[0].length;
        const k = m ? parseInt(m[0], 10) : 1;
        for (const [el, n] of Object.entries(inner)) out[el] = (out[el] ?? 0) + n * k;
      } else if (/[A-Z]/.test(text[i])) {
        let el = text[i++];
        if (/[a-z]/.test(text[i] ?? '')) el += text[i++];
        const m = /^\d+/.exec(text.slice(i));
        if (m) i += m[0].length;
        out[el] = (out[el] ?? 0) + (m ? parseInt(m[0], 10) : 1);
      } else i++;
    }
    return out;
  };
  return read();
}
