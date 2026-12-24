import {
  BOOK_INVERSES,
  BOOK_LETTERS,
  BOOK_OPERATORS,
  bookWords,
  markedPrimes,
  unitAfterNumber,
} from './bookLetters';

const RLI = '\u2067';
const PDI = '\u2069';
const HAIR = '\u200A';

const MATHISH = /^[A-Za-z0-9\s().,+\-−=′'/[\]|°×·\u0370-\u03ff]+$/;
const NAME =
  /(?<![A-Za-z\d])(?<![A-Za-z]{2}-)(?:[A-Z]+\d*|\d*[A-Za-z]\d*)(?![A-Za-z\d])(?!-[A-Za-z]{2})/g;
const UNIT = /(?<=\d|\d )(?:mm|cm|km|kg|m|g|N|J)(?![A-Za-z\d/])/g;
const NUMBER = /[-−]?\d+(?:\.\d+)?/g;
const ARABIC = /\p{Script=Arabic}/u;

const isolated = (text: string) => text.replace(NUMBER, (n) => RLI + n.replace('-', '−') + PDI);

function mapped(text: string, pattern: RegExp): string {
  return text.replace(pattern, (run: string, at: number) => {
    const unit = unitAfterNumber(text.slice(0, at), run);
    if (unit) return unit;
    const letters = run.match(/[A-Za-z]/g) ?? [];
    if (letters.length > 2 && letters.some((l) => !BOOK_LETTERS[l])) return run;
    return run
      .replace(/(?<=[A-Za-z])(?=[A-Za-z])/g, HAIR)
      .replace(/[A-Za-z]/g, (l) => BOOK_LETTERS[l] ?? l);
  });
}

export function bookSceneText(text: string): string {
  if (!/[0-9A-Za-z]/.test(text)) return text;
  if (ARABIC.test(text)) {
    const out = isolated(markedPrimes(mapped(text.replace(UNIT, bookWords), NAME)));
    return out === text ? text : RLI + out + PDI;
  }
  if (!MATHISH.test(text)) return text;
  for (const { 0: word, index } of text.matchAll(/[A-Za-z]+/g))
    if (
      word.length > 1 &&
      word !== word.toUpperCase() &&
      !unitAfterNumber(text.slice(0, index), word)
    )
      return text;
  return RLI + isolated(markedPrimes(mapped(text, /[A-Za-z]+/g)).replace(/,/g, '،')) + PDI;
}

const FORMULA = /^[A-Za-z0-9\s().,+\-−=′'/[\]|°×·*^_<>≤≥≠≈%²³¹⁰⁴-⁹⁻₀-₉\u0370-\u03ff]+$/;
const NAMED = /[A-Za-z=°\u0370-\u03ff]/;
const SIGNS: [RegExp, string][] = [
  [/−/g, '-'],
  [/′/g, "'"],
  [/%/g, '\\%'],
  [/°/g, '^{\\circ}'],
  [/×/g, '\\times '],
  [/[·*]/g, '\\cdot '],
  [/≤/g, '\\le '],
  [/≥/g, '\\ge '],
  [/≠/g, '\\ne '],
  [/≈/g, '\\approx '],
];

const plain = (digits: string) => digits.normalize('NFKC').replace('−', '-');

export function figureTex(text: string): string | null {
  if (!FORMULA.test(text) || !NAMED.test(text)) return null;
  let words = true;
  const named = text.replace(/[A-Za-z]+/g, (found: string, at: number) => {
    const unit = unitAfterNumber(text.slice(0, at), found);
    if (unit) return `\\,\\text{${unit}}`;
    if (BOOK_OPERATORS[found] || BOOK_INVERSES[found] || found === 'ln') return `\\${found} `;
    const product =
      found.length === 1 ||
      found === found.toUpperCase() ||
      (found.length === 2 && text.includes('='));
    words &&= product;
    return found;
  });
  if (!words) return null;
  const tex = named
    .replace(/°\s*C(?![A-Za-z])/g, '°\\text{م}')
    .replace(/[⁻²³¹⁰⁴-⁹]+/g, (run) => `^{${plain(run)}}`)
    .replace(/[₀-₉]+/g, (run) => `_{${plain(run)}}`)
    .replace(
      /([\^_])(?:\(([^()]*)\)|(-?\d+))/g,
      (_, mark, group, digits) => `${mark}{${group ?? digits}}`
    );
  return SIGNS.reduce((out, [sign, command]) => out.replace(sign, () => command), tex);
}
