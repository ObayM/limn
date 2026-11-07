import { describe, it, expect } from 'vitest';
import {
  balanceReport,
  describeImbalance,
  isReaction,
  parseEquation,
  parseFormula,
  reactionSpans,
} from '@/engine/chem/equation';

const SPECIES: [string, Record<string, number>, number][] = [
  ['Fe_2O_3', { Fe: 2, O: 3 }, 0],
  ['Fe_3O_4', { Fe: 3, O: 4 }, 0],
  ['Ca(OH)_2', { Ca: 1, O: 2, H: 2 }, 0],
  ['K_4[Fe(CN)_6]', { K: 4, Fe: 1, C: 6, N: 6 }, 0],
  ['K_3[Fe(CN)_6]', { K: 3, Fe: 1, C: 6, N: 6 }, 0],
  ['CuSO_4 \\cdot 5H_2O', { Cu: 1, S: 1, O: 9, H: 10 }, 0],
  ['CuSO_4.5H_2O', { Cu: 1, S: 1, O: 9, H: 10 }, 0],
  ['CuSO_4 \\cdotp 5H_2O', { Cu: 1, S: 1, O: 9, H: 10 }, 0],
  ['FeSO_4 \\cdot 7H_2O', { Fe: 1, S: 1, O: 11, H: 14 }, 0],
  ['FeSO_4.NO', { Fe: 1, S: 1, O: 5, N: 1 }, 0],
  ['Fe^{3+}', { Fe: 1 }, 3],
  ['Fe^{2+}', { Fe: 1 }, 2],
  ['Fe^{+3}', { Fe: 1 }, 3],
  ['SO_4^{2-}', { S: 1, O: 4 }, -2],
  ['SO_4^{2−}', { S: 1, O: 4 }, -2],
  ['PO_4^{3-}', { P: 1, O: 4 }, -3],
  ['MnO_4^-', { Mn: 1, O: 4 }, -1],
  ['Cr_2O_7^{2-}', { Cr: 2, O: 7 }, -2],
  ['NO^-_{3(aq)}', { N: 1, O: 3 }, -1],
  ['Cl^-', { Cl: 1 }, -1],
  ['Ag^+', { Ag: 1 }, 1],
  ['NH_4^+', { N: 1, H: 4 }, 1],
  ['e^-', {}, -1],
  ['e^{-}', {}, -1],
  ['[Cu(H_2O)_4]^{2+}', { Cu: 1, H: 8, O: 4 }, 2],
  ['H_2O', { H: 2, O: 1 }, 0],
  ['H_{2}O', { H: 2, O: 1 }, 0],
  ['\\mathrm{H_2O}', { H: 2, O: 1 }, 0],
  ['\\mathrm{H_2O_{(l)}}', { H: 2, O: 1 }, 0],
  ['\\mathrm{H_{2(g)}}', { H: 2 }, 0],
  ['\\mathrm{Fe_{(s)}}', { Fe: 1 }, 0],
  ['\\mathrm{Fe_3O_4{_{(s)}}}', { Fe: 3, O: 4 }, 0],
  ['Fe(s)', { Fe: 1 }, 0],
  ['H_2O(l)', { H: 2, O: 1 }, 0],
  ['NaCl(aq)', { Na: 1, Cl: 1 }, 0],
  ['CO_2(g)', { C: 1, O: 2 }, 0],
  ['AgCl \\downarrow', { Ag: 1, Cl: 1 }, 0],
  ['H_2 \\uparrow', { H: 2 }, 0],
  ['KMnO_4', { K: 1, Mn: 1, O: 4 }, 0],
  ['K_2Cr_2O_7', { K: 2, Cr: 2, O: 7 }, 0],
  ['(NH_4)_2SO_4', { N: 2, H: 8, S: 1, O: 4 }, 0],
  ['Na_2S_2O_3', { Na: 2, S: 2, O: 3 }, 0],
  ['Pb(CH_3COO)_2', { Pb: 1, C: 4, H: 6, O: 4 }, 0],
  ['(CH_3COO)_2Pb', { Pb: 1, C: 4, H: 6, O: 4 }, 0],
  ['Fe_2(SO_4)_3', { Fe: 2, S: 3, O: 12 }, 0],
  ['Ca(HCO_3)_2', { Ca: 1, H: 2, C: 2, O: 6 }, 0],
  ['Co', { Co: 1 }, 0],
  ['CO', { C: 1, O: 1 }, 0],
  ['NH_4OH', { N: 1, H: 5, O: 1 }, 0],
];

const NOT_SPECIES = [
  '',
  'X',
  'M^+',
  'Fe_',
  'Fe^',
  'Fe_{2',
  'Fe_2O_',
  '\\mathrm{Fe_2O_3',
  'Fe_2O_3}',
  '(NH_4',
  'NH_4)',
  'H2O',
  '2H_2O',
  'حديد',
  '\\text{حديد}',
  '\\text{Fe}',
  '\\mathrm{\\text{Fe}}',
  'Fe^{3+}O',
  'Fe^{3+}^{2+}',
  'Fe_2_3',
  'Fe_{}',
  'Fe^{x}',
  'Fe^\\circ',
  'Fe \\rightarrow Fe^{2+}',
  '\\Delta',
  'Qq',
  'H_0',
];

describe('parseFormula', () => {
  it.each(SPECIES)('%s', (tex, atoms, charge) => {
    expect(parseFormula(tex)).toEqual({ atoms, charge });
  });

  it.each(NOT_SPECIES)('returns null for %j', (tex) => {
    expect(parseFormula(tex)).toBeNull();
  });
});

const BALANCED = [
  '\\mathrm{Fe_2O_3 + 3CO \\xrightarrow{>700^\\circ C} 2Fe + 3CO_2}',
  '\\mathrm{3Fe + 4H_2O \\rightarrow Fe_3O_4 + 4H_2}',
  '\\mathrm{Ag^+ + Cl^- \\rightarrow AgCl \\downarrow}',
  '\\mathrm{3Fe + 4H_2O \\longrightarrow Fe_3O_4 + 4H_2}',
  '\\mathrm{4Fe + 6H_2O + 3O_2 \\longrightarrow 4Fe(OH)_3}',
  '\\mathrm{3Fe + 8H_2SO_4 \\xrightarrow{conc} FeSO_4 + Fe_2(SO_4)_3 + 4SO_2 + 8H_2O}',
  '\\mathrm{FeCO_{3(s)} \\xrightarrow{\\Delta} FeO_{(s)} + CO_{2(g)}}',
  '\\mathrm{(COO)_2Fe_{(s)} \\xrightarrow[\\text{بمعزل عن الهواء}]{\\Delta} FeO_{(s)} + CO_{2(g)} + CO_{(g)}}',
  '\\mathrm{Na^+_{(aq)} + Cl^-_{(aq)} + Ag^+_{(aq)} + NO^-_{3(aq)} \\longrightarrow Na^+_{(aq)} + NO^-_{3(aq)} + AgCl_{(s)}}',
  '2\\mathrm{H_2O_{2(l)}} \\xrightarrow{\\mathrm{MnO_2}} 2\\mathrm{H_2O_{(l)}} + \\mathrm{O_{2(g)}}',
  '2\\mathrm{SO_{2(g)}} + \\mathrm{O_{2(g)}} \\xrightarrow[450^\\circ\\mathrm{C}]{\\mathrm{V_2O_5}} 2\\mathrm{SO_{3(g)}}',
  '\\mathrm{N_{2(g)}} + 3\\mathrm{H_{2(g)}} \\xrightarrow[\\mathrm{Fe}]{500^\\circ\\mathrm{C}\\ /\\ 200\\text{ atm}} 2\\mathrm{NH_{3(g)}}',
  '\\mathrm{N_2 + 3H_2 \\rightleftharpoons 2NH_3}',
  '\\mathrm{N_2 + 3H_2 \\rightleftarrows 2NH_3}',
  '\\mathrm{N_2 + 3H_2 \\leftrightarrows 2NH_3}',
  '\\mathrm{SO_{3(g)}} + \\mathrm{H_2O_{(l)}} \\longrightarrow \\mathrm{H_2SO_{4(aq)}}',
  '\\underset{\\text{أكسيد حديد (III)}}{\\mathrm{Fe_2O_{3(s)}}} + 3\\mathrm{CO_{(g)}} \\xrightarrow[>700^\\circ\\mathrm{C}]{\\Delta} \\underset{\\text{حديد}}{2\\mathrm{Fe_{(s)}}} + 3\\mathrm{CO_{2(g)}}',
  '\\underset{\\text{أكسيد حديد (II)}}{2\\mathrm{FeO_{(s)}}} + \\frac{1}{2}\\mathrm{O_{2(g)}} \\xrightarrow{\\Delta} \\underset{\\text{أكسيد حديد (III)}}{\\mathrm{Fe_2O_{3(s)}}}',
  '2\\underset{\\text{أكسيد حديد مغناطيسي}}{\\mathrm{Fe_3O_{4(s)}}} + \\frac{1}{2}\\mathrm{O_{2(g)}} \\xrightarrow{\\Delta} 3\\underset{\\text{أكسيد حديد (III)}}{\\mathrm{Fe_2O_{3(s)}}}',
  '\\mathrm{2FeO + 1/2 O_2 \\to Fe_2O_3}',
  '\\mathrm{Fe_2O_3 + 3H_2 \\to 2Fe + 3H_2O}',
  '\\mathrm{Fe^{3+} + 3e^- \\rightarrow Fe}',
  '\\mathrm{Fe^{2+} \\rightarrow Fe^{3+} + e^-}',
  '\\mathrm{MnO_4^- + 8H^+ + 5Fe^{2+} \\rightarrow Mn^{2+} + 5Fe^{3+} + 4H_2O}',
  '\\mathrm{Cr_2O_7^{2-} + 14H^+ + 6Fe^{2+} \\rightarrow 2Cr^{3+} + 6Fe^{3+} + 7H_2O}',
  '\\mathrm{CuSO_4 \\cdot 5H_2O \\rightarrow CuSO_4 + 5H_2O}',
  '\\mathrm{FeSO_4 \\cdot 7H_2O \\xrightarrow{\\Delta} FeSO_4 + 7H_2O}',
  '\\mathrm{2Na_3PO_4 + 3BaCl_2 \\rightarrow 6NaCl + Ba_3(PO_4)_2 \\downarrow}',
  '\\mathrm{Na_2S_2O_3 + 2HCl \\rightarrow 2NaCl + H_2O + SO_2 \\uparrow + S \\downarrow}',
  '\\mathrm{5NaNO_2 + 2KMnO_4 + 3H_2SO_4 \\rightarrow 5NaNO_3 + K_2SO_4 + 2MnSO_4 + 3H_2O}',
  '\\mathrm{2KMnO_4 + 5H_2O_2 + 3H_2SO_4 \\rightarrow K_2SO_4 + 2MnSO_4 + 5O_2 + 8H_2O}',
  '\\mathrm{(NH_4)_2SO_4 + 2NaOH \\rightarrow Na_2SO_4 + 2NH_3 + 2H_2O}',
  '\\mathrm{Pb(CH_3COO)_2 + H_2S \\rightarrow PbS + 2CH_3COOH}',
  '\\mathrm{2K_4[Fe(CN)_6] + Cl_2 \\rightarrow 2K_3[Fe(CN)_6] + 2KCl}',
  '\\mathrm{Fe(s) + 2HCl(aq) \\rightarrow FeCl_2(aq) + H_2(g)}',
  '\\mathrm{Fe}^{3+} + 3\\mathrm{OH}^- \\rightarrow \\mathrm{Fe(OH)_3} \\downarrow',
  '\\mathrm{Fe^{3+}} + \\mathrm{SCN^-} \\rightarrow \\mathrm{[Fe(SCN)]^{2+}}',
  '\\mathrm{FeSO_4.NO} \\rightarrow \\mathrm{FeSO_4} + \\mathrm{NO}',
  '\\mathrm{FeSO_4 + NO \\rightarrow FeSO_4.NO}',
  '\\mathrm{H^+ + OH^- \\to H_2O}',
  '\\mathrm{2H_2 + O_2 \\rightarrow 2H_2O}',
  '\\mathrm{Cu^{2+} + 2e^- \\to Cu}',
];

const UNBALANCED: [string, string][] = [
  ['\\mathrm{Fe + O_2 \\rightarrow Fe_2O_3}', 'Fe: 1 left, 2 right; O: 2 left, 3 right'],
  ['\\mathrm{2Fe + 3Cl_2 \\rightarrow FeCl_3}', 'Fe: 2 left, 1 right; Cl: 6 left, 3 right'],
  ['\\mathrm{3Fe + 4H_2O \\rightarrow Fe_3O_4 + 3H_2}', 'H: 8 left, 6 right'],
  [
    '\\mathrm{Fe_2O_3 + 2CO \\xrightarrow{>700^\\circ C} 2Fe + 3CO_2}',
    'O: 5 left, 6 right; C: 2 left, 3 right',
  ],
  ['\\mathrm{Ag^+ + Cl^- \\rightarrow AgCl^+}', 'charge: 0 left, +1 right'],
  ['\\mathrm{Fe^{3+} + 2e^- \\rightarrow Fe}', 'charge: +1 left, 0 right'],
  ['\\mathrm{Fe^{3+} + e^- \\rightarrow Fe^{3+}}', 'charge: +2 left, +3 right'],
  ['\\mathrm{Fe^{2+} \\rightarrow Fe^{3+}}', 'charge: +2 left, +3 right'],
  [
    '\\mathrm{MnO_4^- + 5Fe^{2+} \\rightarrow Mn^{2+} + 5Fe^{3+} + 4H_2O}',
    'H: 0 left, 8 right; charge: +9 left, +17 right',
  ],
  ['\\mathrm{2FeO + O_2 \\to Fe_2O_3}', 'O: 4 left, 3 right'],
  ['\\mathrm{FeO + 1/2 O_2 \\to Fe_2O_3}', 'Fe: 1 left, 2 right; O: 2 left, 3 right'],
  [
    '\\mathrm{CuSO_4 \\cdot 5H_2O \\rightarrow CuSO_4 + 4H_2O}',
    'O: 9 left, 8 right; H: 10 left, 8 right',
  ],
  ['\\mathrm{N_2 + H_2 \\rightleftharpoons 2NH_3}', 'H: 2 left, 6 right'],
  [
    '\\mathrm{Na_3PO_4 + 3BaCl_2 \\rightarrow 6NaCl + Ba_3(PO_4)_2}',
    'Na: 3 left, 6 right; P: 1 left, 2 right; O: 4 left, 8 right',
  ],
  [
    '\\mathrm{(NH_4)_2SO_4 + NaOH \\rightarrow Na_2SO_4 + 2NH_3 + 2H_2O}',
    'H: 9 left, 10 right; O: 5 left, 6 right; Na: 1 left, 2 right',
  ],
  [
    '2\\mathrm{FeO_{(s)}} + \\frac{1}{2}\\mathrm{O_{2(g)}} \\xrightarrow{\\Delta} 2\\mathrm{Fe_2O_{3(s)}}',
    'Fe: 2 left, 4 right; O: 3 left, 6 right',
  ],
];

describe('parseEquation and balanceReport', () => {
  it.each(BALANCED)('balanced: %s', (tex) => {
    const eq = parseEquation(tex);
    expect(eq).not.toBeNull();
    expect(balanceReport(eq!).ok).toBe(true);
  });

  it.each(UNBALANCED)('unbalanced: %s', (tex, off) => {
    const eq = parseEquation(tex);
    expect(eq).not.toBeNull();
    const report = balanceReport(eq!);
    expect(report.ok).toBe(false);
    expect(describeImbalance(report)).toBe(off);
  });

  it('keeps the reversible flag', () => {
    expect(parseEquation('N_2 + 3H_2 \\rightleftharpoons 2NH_3')!.reversible).toBe(true);
    expect(parseEquation('N_2 + 3H_2 \\rightarrow 2NH_3')!.reversible).toBe(false);
  });

  it('reads coefficients, fractions and a leading decimal', () => {
    const eq = parseEquation('\\frac{3}{2}O_2 + 2H_2 \\to 2H_2O')!;
    expect(eq.left.map((t) => t.coef)).toEqual([1.5, 2]);
    expect(parseEquation('0.5O_2 + H_2 \\to H_2O')!.left[0].coef).toBe(0.5);
  });

  it('reads an equation broken across lines', () => {
    for (const tex of [
      '2\\mathrm{Na_3PO_4} + 3\\mathrm{BaCl_2} \\\\ \\to 6\\mathrm{NaCl} + \\mathrm{Ba_3(PO_4)_2}',
      '\\begin{gathered} 2\\mathrm{Na_3PO_4} + 3\\mathrm{BaCl_2} \\\\ \\to 6\\mathrm{NaCl} + \\mathrm{Ba_3(PO_4)_2} \\end{gathered}',
    ])
      expect(balanceReport(parseEquation(tex)!).ok).toBe(true);
    expect(
      balanceReport(
        parseEquation(
          '\\mathrm{Na_3PO_4} + 3\\mathrm{BaCl_2} \\\\ \\to 6\\mathrm{NaCl} + \\mathrm{Ba_3(PO_4)_2}'
        )!
      ).ok
    ).toBe(false);
  });

  const NOT_EQUATIONS = [
    '',
    'Fe_2O_3',
    '\\rightarrow',
    '\\xrightarrow[\\Delta]{\\mathrm{Cl_2}}',
    '\\mathrm{X + HCl_{(aq)}} \\xrightarrow{\\text{dil}}',
    '\\mathrm{Fe + O_2} \\rightarrow',
    '\\rightarrow \\mathrm{Fe_2O_3}',
    '\\mathrm{Fe + } \\rightarrow \\mathrm{Fe}',
    '\\mathrm{FeO} \\xrightarrow{\\mathrm{HCl}} \\mathrm{FeCl_2} \\xrightarrow{\\mathrm{NH_4OH}} \\mathrm{Fe(OH)_2}',
    '\\mathrm{FeO \\xrightarrow[\\text{في الهواء}]{\\text{تسخين}} Fe_2O_3 \\xrightarrow{\\Delta} Fe}',
    '3\\mathrm{X} + 2\\mathrm{O_2} \\xrightarrow{\\Delta} \\mathrm{Y}',
    '\\mathrm{M_{(g)} \\longrightarrow M^+_{(g)} + e^-}',
    '\\mathrm{حديد + أكسجين \\rightarrow أكسيد حديد}',
    '\\text{حديد} + \\text{أكسجين} \\rightarrow \\text{أكسيد}',
    '\\mathrm{Fe_2O_3 + \\text{CO} \\rightarrow 2Fe + 3CO_2}',
    '\\mathrm{Fe_2O_3 + 3CO \\rightarrow 2Fe + 3CO_2',
    '\\mathrm{Fe_2O_3 + 3CO \\rightarrow 2Fe + 3CO_2 \\relax}',
    '\\mathrm{2Fe + 3Cl_2 \\relax \\rightarrow FeCl_3}',
    '\\frac{R_1}{R_2} \\to 2',
    'x \\to 0',
    'f(x) \\to \\infty',
    '\\mathrm{A \\to B}',
    '\\begin{matrix} \\mathrm{COO} \\\\ | \\end{matrix} \\to \\mathrm{FeO}',
    '{\\mathrm{FeSO_4} \\atop \\mathrm{Fe_2(SO_4)_3}} \\to \\mathrm{Fe}',
    '\\mathrm{FeO} \\leftrightarrow \\mathrm{FeO}',
    '\\mathrm{4Ca + W \\longrightarrow 4CaO + 3Fe}',
    '\\mathrm{C_2H_6 \\xrightarrow{-2H} C_2H_4}',
    '\\mathrm{C_2H_6 \\xrightarrow[+\\mathrm{H}]{\\Delta} C_2H_4}',
    '\\mathrm{2Fe_2O_3.3H_2O_{(s)} \\xrightarrow{\\Delta} 2Fe_2O_{3(s)} + 3H_2O_{(v)}}',
  ];

  it.each(NOT_EQUATIONS)('returns null for %j', (tex) => {
    expect(parseEquation(tex)).toBeNull();
  });
});

describe('reactionSpans', () => {
  it('finds math spans that hold a reaction arrow and no others', () => {
    const text =
      'Fe is $\\mathrm{Fe}$ and $$\\mathrm{2Fe + 3Cl_2 \\rightarrow 2FeCl_3}$$ then $x \\to 0$ and $\\mathrm{N_2 \\rightleftharpoons 2N}$ but not $\\mathrm{H_2O}$.';
    expect(reactionSpans(text)).toEqual([
      '\\mathrm{2Fe + 3Cl_2 \\rightarrow 2FeCl_3}',
      'x \\to 0',
      '\\mathrm{N_2 \\rightleftharpoons 2N}',
    ]);
  });

  it('ignores fills and arrows outside math', () => {
    expect(reactionSpans('a \\rightarrow b with ${x} and $\\mathrm{Fe}$')).toEqual([]);
    expect(reactionSpans('$\\mathrm{FeO} \\top \\mathrm{Fe}$')).toEqual([]);
  });
});

describe('isReaction', () => {
  const reaction = (tex: string) => isReaction(parseEquation(tex)!);

  it.each([
    '\\mathrm{Mn^{2+}} \\to \\mathrm{Mn^{3+}}',
    '\\mathrm{Fe_2(SO_4)_3} \\to \\mathrm{Fe^{3+}}',
    '\\mathrm{V_2O_5} \\longrightarrow \\mathrm{V_2O_3}',
    '\\mathrm{Fe_2O_3} \\longrightarrow \\mathrm{FeSO_4}',
    'I \\to 3I',
    'P \\to 2P',
  ])('treats %s as a change, not an equation', (tex) => {
    expect(reaction(tex)).toBe(false);
  });

  it.each([
    '\\mathrm{N_2O_4 \\rightarrow 2NO_2}',
    '\\mathrm{N_2O_4 \\rightleftharpoons NO_2}',
    '\\mathrm{Fe^{3+} + e^- \\rightarrow Fe^{2+}}',
    '\\mathrm{2Fe + 3Cl_2 \\rightarrow FeCl_3}',
  ])('keeps %s', (tex) => {
    expect(reaction(tex)).toBe(true);
  });
});
