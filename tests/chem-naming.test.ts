import { describe, it, expect } from 'vitest';
import fixture from './fixtures/chem/names.json';
import { nameOf, normalizeName } from '@/engine/chem/naming';
import { alkaneIsomers, alkeneIsomers } from '@/engine/chem/canon';
import { SmilesError } from '@/engine/chem/smiles';

const ENGLISH: [string, string][] = [
  ['C', 'methane'],
  ['CC', 'ethane'],
  ['CC(C)C', '2-methylpropane'],
  ['CC(C)(C)C', '2,2-dimethylpropane'],
  ['CC(C)CC(C)C', '2,4-dimethylpentane'],
  ['CCC(CC)C(C)CCC(C)CC', '3-ethyl-4,7-dimethylnonane'],
  ['CCC(C(C)C)C(C)C', '3-ethyl-2,4-dimethylpentane'],
  ['C=C', 'ethene'],
  ['C=CC', 'propene'],
  ['C=CCC', 'but-1-ene'],
  ['CC=CC', 'but-2-ene'],
  ['CC(C)=C', '2-methylprop-1-ene'],
  ['C#C', 'ethyne'],
  ['CC#CC', 'but-2-yne'],
  ['C#CCC', 'but-1-yne'],
  ['ClCCCl', '1,2-dichloroethane'],
  ['CC(Cl)Cl', '1,1-dichloroethane'],
  ['CCBr', 'bromoethane'],
  ['CC(C)Br', '2-bromopropane'],
  ['ClC(Cl)Cl', 'trichloromethane'],
  ['FC(F)=C(F)F', 'tetrafluoroethene'],
  ['CC(Cl)C(Br)CCI', '3-bromo-4-chloro-1-iodopentane'],
  ['CCO', 'ethanol'],
  ['CCCO', 'propan-1-ol'],
  ['CC(C)O', 'propan-2-ol'],
  ['CC(C)(O)C', '2-methylpropan-2-ol'],
  ['CC(C)CO', '2-methylpropan-1-ol'],
  ['OCCO', 'ethane-1,2-diol'],
  ['OCC(O)CO', 'propane-1,2,3-triol'],
  ['CC(=O)O', 'ethanoic acid'],
  ['CC(C)CC(=O)O', '3-methylbutanoic acid'],
  ['OC(=O)C(Cl)C', '2-chloropropanoic acid'],
  ['CC(=O)OCC', 'ethyl ethanoate'],
  ['CCC(=O)OC', 'methyl propanoate'],
  ['C1CC1', 'cyclopropane'],
  ['CC1(C)CC1', '1,1-dimethylcyclopropane'],
  ['CC1=CCCCC1', '1-methylcyclohexene'],
  ['C1CCC(O)CC1', 'cyclohexanol'],
  ['c1ccccc1', 'benzene'],
  ['Clc1ccccc1', 'chlorobenzene'],
  ['Clc1ccc(Cl)cc1', '1,4-dichlorobenzene'],
  ['Cc1cc(C)cc(C)c1', '1,3,5-trimethylbenzene'],
  ['Oc1ccccc1', 'phenol'],
  ['Cc1ccccc1O', '2-methylphenol'],
  ['O=C(O)c1ccccc1', 'benzoic acid'],
  ['CCOC(=O)c1ccccc1', 'ethyl benzoate'],
  ['C1=CC=CC=C1', 'benzene'],
  ['[Na+].[O-]C(=O)CCC', 'sodium butanoate'],
];

const book = (s: string) => normalizeName(s);

describe('nameOf', () => {
  it.each(ENGLISH)('names %s as %s', (smiles, name) => {
    expect(nameOf(smiles, 'en')).toBe(name);
  });

  it('writes Arabic names the way the book does', () => {
    const cases: [string, string][] = [
      ['CC(C)CC', '2- ميثيل بيوتان'],
      ['CCC(CC)C(C)(C)C', '3- إيثيل -2 ، 2- ثنائي ميثيل بنتان'],
      ['C=CCC', '1- بيوتين'],
      ['CC=CC', '2- بيوتين'],
      ['CC(C)=CC', '2- ميثيل -2- بيوتين'],
      ['CC#CC', '2- بيوتاين'],
      ['ClCCCl', '1 ، 2- ثنائي كلورو إيثان'],
      ['CCCO', '1- بروبانول'],
      ['OCC(O)CO', '1 ، 2 ، 3- ثلاثي هيدروكسي بروبان'],
      ['CC(=O)O', 'حمض الإيثانويك'],
      ['CC(=O)OC', 'إيثانوات الميثيل'],
      ['CCOC(=O)c1ccccc1', 'بنزوات الإيثيل'],
      ['CC1(C)CC1', '1 ، 1- ثنائي ميثيل بروبان حلقي'],
      ['Oc1ccccc1', 'فينول'],
      ['Clc1ccc(Cl)cc1', '1 ، 4- ثنائي كلوروبنزين'],
      ['[Na+].[O-]C(=O)CCC', 'بيوتانوات الصوديوم'],
    ];
    for (const [smiles, name] of cases) expect(book(nameOf(smiles, 'ar')!)).toBe(book(name));
  });

  it('numbers from the end that gives the lowest sum, then the alphabet', () => {
    expect(nameOf('CC(C)CC(Br)C', 'en')).toBe('2-bromo-4-methylpentane');
    expect(nameOf('CCC(C)C(Cl)C(C)(C)Cl', 'en')).toBe('2,3-dichloro-2,4-dimethylhexane');
    expect(nameOf('CC(C)C(CC)CCC', 'en')).toBe('3-ethyl-2-methylhexane');
  });

  it('names the same molecule alike however it is written', () => {
    const groups = [
      ['CC(C)CCC', 'CCCC(C)C', 'C(C)(C)CCC'],
      ['OC(=O)CC', 'CCC(O)=O', 'CCC(=O)O'],
      ['c1ccccc1Cl', 'Clc1ccccc1', 'ClC1=CC=CC=C1'],
    ];
    for (const g of groups)
      for (const lang of ['en', 'ar'] as const)
        expect(new Set(g.map((s) => nameOf(s, lang))).size, g.join()).toBe(1);
  });

  it('gives every alkane and alkene isomer its own name', () => {
    for (const n of [4, 5, 6, 7, 8]) {
      const names = alkaneIsomers(n).map((s) => nameOf(s, 'en'));
      expect(names.every((x) => x !== null)).toBe(true);
      expect(new Set(names).size).toBe(names.length);
      expect(new Set(alkaneIsomers(n).map((s) => nameOf(s, 'ar'))).size).toBe(names.length);
    }
    for (const n of [4, 5, 6, 7]) {
      const names = alkeneIsomers(n).map((s) => nameOf(s, 'en'));
      expect(names.every((x) => x !== null)).toBe(true);
      expect(new Set(names).size).toBe(names.length);
    }
    expect(
      alkeneIsomers(4)
        .map((s) => nameOf(s, 'en'))
        .sort()
    ).toEqual(['2-methylprop-1-ene', 'but-1-ene', 'but-2-ene']);
  });

  it('answers null for structures outside the book families and throws SmilesError on bad input', () => {
    for (const s of [
      'COC',
      'CC(=O)C',
      'CCC=O',
      'CN',
      'c1ccc2ccccc2c1',
      'C=CC=C',
      '[CH2]CC[CH2]',
      'C.C',
    ])
      expect(nameOf(s, 'en'), s).toBeNull();
    expect(() => nameOf('C(', 'en')).toThrow(SmilesError);
  });
});

describe('normalizeName', () => {
  it('ignores spaces, hyphens and commas', () => {
    expect(normalizeName('3- إيثيل -2 ، 2- ثنائي ميثيل بنتان')).toBe(
      normalizeName('3-إيثيل-2،2-ثنائي ميثيل بنتان')
    );
    expect(normalizeName('2,2-Dimethyl propane')).toBe(normalizeName('2, 2 - dimethylpropane'));
  });

  it('reads Arabic-Indic digits as western ones', () => {
    expect(normalizeName('٢ ، ٣- ثنائي ميثيل')).toBe(normalizeName('2،3- ثنائي ميثيل'));
    expect(normalizeName('۱- بيوتين')).toBe(normalizeName('1- بيوتين'));
  });

  it('folds ي/ى, ة/ه, hamza forms and the article after حمض', () => {
    expect(normalizeName('ثنائى')).toBe(normalizeName('ثنائي'));
    expect(normalizeName('مثيلة')).toBe(normalizeName('مثيله'));
    expect(normalizeName('أيزو')).toBe(normalizeName('ايزو'));
    expect(normalizeName('إيثان')).toBe(normalizeName('ايثان'));
    expect(normalizeName('آمين')).toBe(normalizeName('امين'));
    expect(normalizeName('حمض الإيثانويك')).toBe(normalizeName('حمض ايثانويك'));
  });

  it('ignores English case and Arabic diacritics', () => {
    expect(normalizeName('But-1-ENE')).toBe(normalizeName('but-1-ene'));
    expect(normalizeName('بُيُوتَان')).toBe(normalizeName('بيوتان'));
  });

  it('keeps different names different', () => {
    expect(normalizeName('2- بيوتين')).not.toBe(normalizeName('1- بيوتين'));
    expect(normalizeName('بيوتان')).not.toBe(normalizeName('بيوتين'));
  });
});

describe('book names', () => {
  it('matches the book on every pair it prints next to a structure', () => {
    expect(fixture.entries.length).toBeGreaterThan(100);
    for (const e of fixture.entries)
      expect(book(nameOf(e.smiles, 'ar')!), e.smiles).toBe(book(e.ar));
  });

  it('keeps the book typos out of the code', () => {
    for (const t of fixture.typos) {
      expect(book(nameOf(t.smiles, 'ar')!), t.smiles).toBe(book(t.fixed));
      expect(book(nameOf(t.smiles, 'ar')!), t.smiles).not.toBe(book(t.book));
    }
  });
});
