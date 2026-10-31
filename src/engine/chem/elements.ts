export const ELEMENTS = (
  'H He Li Be B C N O F Ne Na Mg Al Si P S Cl Ar K Ca Sc Ti V Cr Mn Fe Co Ni Cu Zn Ga Ge As Se Br Kr ' +
  'Rb Sr Y Zr Nb Mo Tc Ru Rh Pd Ag Cd In Sn Sb Te I Xe Cs Ba La Ce Pr Nd Pm Sm Eu Gd Tb Dy Ho Er Tm Yb Lu ' +
  'Hf Ta W Re Os Ir Pt Au Hg Tl Pb Bi Po At Rn Fr Ra Ac Th Pa U Np Pu Am Cm Bk Cf Es Fm Md No Lr ' +
  'Rf Db Sg Bh Hs Mt Ds Rg Cn Nh Fl Mc Lv Ts Og'
).split(' ');

export type Block = 's' | 'p' | 'd' | 'f';

export interface Place {
  z: number;
  symbol: string;
  period: number;
  group: number | null;
  block: Block;
  slot: number;
}

const PERIOD_END = [2, 10, 18, 36, 54, 86, 118];

export const GROUP_NAMES = [
  'IA',
  'IIA',
  'IIIB',
  'IVB',
  'VB',
  'VIB',
  'VIIB',
  'VIII',
  'VIII',
  'VIII',
  'IB',
  'IIB',
  'IIIA',
  'IVA',
  'VA',
  'VIA',
  'VIIA',
  '0',
];

export const SERIES: number[][] = [
  range(21, 30),
  range(39, 48),
  [57, ...range(72, 80)],
  [89, ...range(104, 112)],
];

function range(a: number, b: number): number[] {
  return Array.from({ length: b - a + 1 }, (_, i) => a + i);
}

export function placeOf(z: number): Place {
  const symbol = ELEMENTS[z - 1];
  const period = PERIOD_END.findIndex((end) => z <= end) + 1;
  const start = PERIOD_END[period - 2] ?? 0;
  const i = z - start;
  const base = { z, symbol, period };
  if (period === 1)
    return { ...base, group: i === 1 ? 1 : 18, block: i === 1 ? 's' : 'p', slot: 0 };
  if (period <= 3) {
    const group = i <= 2 ? i : i + 10;
    return { ...base, group, block: i <= 2 ? 's' : 'p', slot: 0 };
  }
  if (period <= 5) {
    return { ...base, group: i, block: i <= 2 ? 's' : i <= 12 ? 'd' : 'p', slot: 0 };
  }
  const f = period === 6 ? [58, 71] : [90, 103];
  if (z >= f[0] && z <= f[1]) return { ...base, group: null, block: 'f', slot: z - f[0] };
  const lastD = period === 6 ? 80 : 112;
  const firstD = period === 6 ? 57 : 89;
  if (z <= firstD - 1 && z - start <= 2) return { ...base, group: z - start, block: 's', slot: 0 };
  if (z === firstD) return { ...base, group: 3, block: 'd', slot: 0 };
  if (z <= lastD) return { ...base, group: z - (f[1] + 1) + 4, block: 'd', slot: 0 };
  return { ...base, group: 13 + (z - lastD - 1), block: 'p', slot: 0 };
}

export const placeOfSymbol = (symbol: string): Place | null => {
  const z = ELEMENTS.indexOf(symbol) + 1;
  return z ? placeOf(z) : null;
};
