import { LETTERS, indicDigits } from './notation';

const RLI = '\u2067';
const LRI = '\u2066';
const PDI = '\u2069';

const MATHISH = /^[A-Za-z0-9\s().,+\-−=′'/[\]|°×·\u0370-\u03ff]+$/;
const NAME =
  /(?<![A-Za-z\d])(?<![A-Za-z]{2}-)(?:[A-Z]+\d*|\d*[A-Za-z]\d*)(?![A-Za-z\d])(?!-[A-Za-z]{2})/g;
const ARABIC = /\p{Script=Arabic}/u;
const NUMBER = /[-−]?\d+(?:\.\d+)?/g;
const SCENE_LETTERS: Record<string, string> = { ...LETTERS, i: 'ت' };

// svg <text> takes no markup, so direction comes from unicode isolates: the
// label reads right to left as a unit inside the ltr scene, and each signed
// number is its own run so a minus lands on its reading side, as in the math
const number = (n: string) => RLI + indicDigits(n.replace('-', '−')) + PDI;

const pointName = (w: string) => {
  const letters = w.match(/[A-Za-z]/g) ?? [];
  if (letters.length > 2 && letters.some((l) => !SCENE_LETTERS[l])) return w;
  return w.replace(/[A-Za-z]/g, (l) => SCENE_LETTERS[l] ?? l);
};

export function arabicSceneText(s: string): string {
  if (!/[0-9]/.test(s) && !/[A-Za-z]/.test(s)) return s;
  if (ARABIC.test(s)) {
    const out = s.replace(NAME, pointName).replace(NUMBER, number);
    return out === s ? s : RLI + out + PDI;
  }
  if (!MATHISH.test(s)) return s;
  const words = s.match(/[A-Za-z]+/g) ?? [];
  if (words.some((w) => w.length > 1 && w !== w.toUpperCase())) return s;
  const out = s
    .replace(/[A-Za-z]+/g, pointName)
    .replace(/,/g, '،')
    .replace(NUMBER, number);
  return RLI + out + PDI;
}

const LETTER = '\\p{Script=Latin}\\p{Script=Greek}µ';
const SCI = '(?:\\s?[×·]\\s?10(?:\\^?[+\\-−]?\\d+|[⁰¹²³⁴-⁹⁺⁻]+))?';
const LTR_RUN = new RegExp(
  `(?:[${LETTER}]|[+\\-−]?\\d[\\d.,]*${SCI}\\s?(?=[${LETTER}%°]))` +
    `[${LETTER}\\d\\p{No}\\s.,:=+\\-−×·÷*/^()\\[\\]%°′'<>≤≥≈≠±√∞_|]*`,
  'gu'
);

function unmatchedClosers(run: string): number {
  let open = 0;
  let extra = 0;
  for (const c of run) {
    if (c === '(' || c === '[') open++;
    else if (c !== ')' && c !== ']') continue;
    else if (open > 0) open--;
    else extra++;
  }
  return extra;
}

// the run ends before sentence punctuation and before a bracket opened outside
// it, or the bracket pair would be split across two directions
function trimRun(run: string): string {
  let body = run.replace(/[\s.,:]+$/u, '');
  while (/[)\]]$/.test(body) && unmatchedClosers(body) > 0) {
    body = body.slice(0, -1).replace(/[\s.,:]+$/u, '');
  }
  return body;
}

// under latin notation an arabic label still reads right to left, but a formula
// or a number with its unit inside it has to stay one left-to-right run:
// "الميل 1 = 3 A" would otherwise come out with the unit ahead of its number
export function latinSceneText(s: string): string {
  if (!ARABIC.test(s) || s.includes(RLI) || s.includes(LRI)) return s;
  const out = s.replace(LTR_RUN, (run) => {
    const body = trimRun(run);
    return LRI + body + PDI + run.slice(body.length);
  });
  return RLI + out + PDI;
}

export const AXIS_NAMES: Record<string, string> = { x: 'س', y: 'ص', z: 'ع' };
