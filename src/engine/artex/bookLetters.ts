const FATHA = '\u064E';
const FATHATAN = '\u064B';

export const BOOK_LETTERS: Record<string, string> = {
  x: 'س',
  y: 'ص',
  z: 'ع',
  t: 'ں',
  u: 'ع',
  v: 'ع',
  f: 'د',
  g: 'ر',
  h: 'هـ',
  k: 'ك',
  a: 'أ',
  b: 'ٮ',
  c: 'حـ',
  d: 'ء',
  e: 'هـ',
  l: 'ل',
  m: 'م',
  n: 'ں',
  r: 'نق',
  s: 'ف',
  i: 'ت',
  w: 'و',
  A: 'أ',
  B: 'ٮ',
  C: 'حـ',
  D: 'ء',
  E: 'هـ',
  F: 'ق',
  H: 'ح',
  K: 'ك',
  L: 'ل',
  M: 'م',
  N: 'ں',
  O: 'و',
  P: 'ل',
  R: 'ر',
  S: 'ف',
  V: 'ح',
  W: 'و',
  X: 'س',
  Y: 'ص',
  Z: 'ع',
};

export const BOOK_OPERATORS: Record<string, string> = {
  sin: 'حـا',
  cos: 'حـتا',
  tan: 'ظا',
  cot: 'ظتا',
  sec: 'قا',
  csc: 'قتا',
  log: 'لو',
  lim: 'نهـا',
};

export const BOOK_INVERSES: Record<string, string> = {
  arcsin: 'sin',
  arccos: 'cos',
  arctan: 'tan',
};

export const BOOK_SETS: Record<string, string> = { R: 'ح', Z: 'ص', N: 'ط', Q: 'ن', C: 'ك' };

export const BOOK_SHAPES: Record<string, string> = {
  ب: 'ٮ',
  ن: 'ں',
  ج: 'حـ',
  جـ: 'حـ',
  جا: 'حـا',
  جتا: 'حـتا',
};

const WORDS: Record<string, string> = {
  mm: 'مم',
  cm: 'سم',
  m: 'م',
  km: 'كم',
  g: 'جم',
  kg: 'كجم',
  s: 'ث',
  sec: 'ث',
  min: 'د',
  h: 'س',
  N: 'نيوتن',
  J: 'جول',
  rad: 'راديان',
  if: 'إذا كان',
  and: 'و',
  or: 'أو',
  otherwise: 'غير ذلك',
};

const ELECTRIC: Record<string, string> = { V: 'فولت', A: 'أمبير', W: 'واط' };

const SPARES: [latin: string, others: string, letters: string[]][] = [
  ['u', 'zZ', ['ل', 'ى']],
  ['v', 'zZu', ['ل', 'ى', 'ك']],
  ['t', 'nN', ['ز']],
  ['h', 'eE', ['ل', 'ك']],
  ['g', 'R', ['ق']],
  ['H', 'V', ['ع', 'ل']],
];

const NAMES =
  /\\(?:begin|end|color|textcolor|operatorname\*?|text[a-z]*|mbox|ce)\s*\{[^{}]*\}|\\[A-Za-z]+/g;
const COUNTING =
  /\\[dt]?binom|\^\s*(\{[^{}]*\}|\w)\s*(?:\\mathrm)?\s*\{?[CP]\}?_|(?<![A-Za-z\\])T_\{?[rk\d]/;
const RANKED = /\\sum|\\prod|_\{?r/;
const INDEXED = /\\sum|\\prod|_\{?i|\\mathbf\{?i(?![a-z])/;
const POLAR =
  /(?<![A-Za-z\\])r(?:_\{?\w\}?)?(?:\^\{?\w\}?)?\s*(?:\\left)?\s*(?:[([]\s*\\cos|e\^\{?[^}]*i)|\|z/;
const SERIES = /(?<![A-Za-z\\])S_/;
const MATHS = /\$\$([^$]+)\$\$|\$([^$]+)\$/g;

function lettersIn(tex: string): Record<string, string> {
  const book = { ...BOOK_LETTERS };
  if (COUNTING.test(tex)) Object.assign(book, { C: 'ق', P: 'ل', T: 'ح', r: 'ر' });
  else if (POLAR.test(tex)) book.r = 'ل';
  else if (RANKED.test(tex)) book.r = 'ر';
  if (SERIES.test(tex)) book.S = 'حـ';

  const bare = tex.replace(NAMES, '');
  if (INDEXED.test(tex)) book.i = bare.includes('r') ? 'ك' : 'ر';
  for (const [latin, others, letters] of SPARES) {
    if (!bare.includes(latin) || ![...others].some((c) => bare.includes(c))) continue;
    const used = Object.keys(book)
      .filter((c) => c !== latin && bare.includes(c))
      .map((c) => book[c]);
    book[latin] = letters.find((l) => !used.includes(l)) ?? book[latin];
  }

  const clashes = (small: string) => {
    const big = small.toUpperCase();
    return book[small] === book[big] && bare.includes(small) && bare.includes(big);
  };
  const sides = 'abc';
  const sidesMarked = [...sides].some(clashes);
  for (const small of Object.keys(book).filter((c) => /[a-z]/.test(c)))
    if (clashes(small) || (sidesMarked && sides.includes(small))) book[small] += FATHA;
  return book;
}

export function bookNames(text: string): string {
  const maths = [...text.matchAll(MATHS)].map((m) => m[1] ?? m[2]).join('\n');
  return Object.entries(lettersIn(maths))
    .filter(([latin, letter]) => BOOK_LETTERS[latin] !== letter)
    .map(([latin, letter]) => latin + letter)
    .sort()
    .join(';');
}

export function bookLettersFor(tex: string, names?: string): Record<string, string> {
  if (!names) return lettersIn(tex);
  const shared = names.split(';').map((name) => [name[0], name.slice(1)]);
  return { ...BOOK_LETTERS, ...Object.fromEntries(shared) };
}

export function primed(letter: string, primes: number): string {
  return letter + ['', FATHA, FATHATAN, FATHATAN + FATHA][primes];
}

export function bookWords(text: string): string {
  if (/\p{Script=Arabic}/u.test(text)) return text;
  const words = text.match(/[A-Za-z]+/g) ?? [];
  return words.every((w) => WORDS[w]) ? text.replace(/[A-Za-z]+/g, (w) => WORDS[w]) : text;
}

const MEASURED = /\d\s?(?:[A-Za-z]{1,2}[/·])?$/;

export function unitAfterNumber(before: string, unit: string): string | undefined {
  if (!MEASURED.test(before) || (unit.length === 1 && /\d$/.test(before))) return undefined;
  return WORDS[unit] ?? ELECTRIC[unit];
}

export const markedPrimes = (text: string) =>
  text
    .replace(/([\u0621-\u066F\u06BA])(?:['′]{2}|″)/g, `$1${FATHATAN}`)
    .replace(/([\u0621-\u066F\u06BA])['′]/g, `$1${FATHA}`);
