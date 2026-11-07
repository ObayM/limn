import { ELEMENTS } from './elements';

export interface Species {
  atoms: Record<string, number>;
  charge: number;
}

export interface Term {
  coef: number;
  species: Species;
}

export interface Equation {
  left: Term[];
  right: Term[];
  reversible: boolean;
}

export interface BalanceReport {
  ok: boolean;
  atoms: { element: string; left: number; right: number }[];
  charge: { left: number; right: number } | null;
}

const SYMBOLS = new Set(ELEMENTS);
const FORWARD = '→';
const REVERSIBLE = '⇌';
const STATE = /\((?:s|l|g|aq|v)\)/y;
const BARE_LETTER = /^[BUVWY](?:_\{?\((?:s|l|g|aq|v)\)\}?|\((?:s|l|g|aq|v)\))?$/;
const REACTION_ARROW =
  /\\(?:x?(?:long)?rightarrow|to|rightleftharpoons|leftrightarrows|rightleftarrows)(?![A-Za-z])/;

const ARROWS: Record<string, string> = {
  rightarrow: FORWARD,
  longrightarrow: FORWARD,
  to: FORWARD,
  rightleftharpoons: REVERSIBLE,
  leftrightarrows: REVERSIBLE,
  rightleftarrows: REVERSIBLE,
};

const DROPPED = new Set([
  ',',
  ';',
  ':',
  '!',
  ' ',
  'quad',
  'qquad',
  'downarrow',
  'uparrow',
  'left',
  'right',
  '\\',
]);

function readGroup(s: string, at: number): [string, number] | null {
  if (s[at] !== '{') return null;
  let depth = 0;
  for (let i = at; i < s.length; i++) {
    if (s[i] === '\\') i++;
    else if (s[i] === '{') depth++;
    else if (s[i] === '}' && --depth === 0) return [s.slice(at + 1, i), i + 1];
  }
  return null;
}

function skipBlank(s: string, at: number): number {
  let i = at;
  while (s[i] === ' ') i++;
  return i;
}

function skipBracket(s: string, at: number): number | null {
  if (s[at] !== '[') return at;
  let depth = 0;
  for (let i = at + 1; i < s.length; i++) {
    if (s[i] === '\\') i++;
    else if (s[i] === '{') depth++;
    else if (s[i] === '}') depth--;
    else if (s[i] === ']' && depth === 0) return i + 1;
  }
  return null;
}

function flatten(s: string): string | null {
  let out = '';
  let i = 0;
  while (i < s.length) {
    const c = s[i];
    if (c === ' ' || c === '\n' || c === '\t' || c === '~') {
      i++;
    } else if (c === '\\') {
      const m = /\\([A-Za-z]+|[\s\S])/y;
      m.lastIndex = i;
      const hit = m.exec(s);
      if (!hit) return null;
      const name = hit[1];
      i += hit[0].length;
      if (name === 'xrightarrow') {
        const bracketAt = skipBlank(s, i);
        const afterBracket = skipBracket(s, bracketAt);
        if (afterBracket === null) return null;
        const g = readGroup(s, skipBlank(s, afterBracket));
        if (!g) return null;
        const notes = [g[0]];
        if (afterBracket > bracketAt) notes.push(s.slice(bracketAt + 1, afterBracket - 1));
        if (notes.some((n) => /^\s*[+\-−]/.test(n))) return null;
        out += FORWARD;
        i = g[1];
      } else if (name in ARROWS) out += ARROWS[name];
      else if (name === 'underset' || name === 'overset') {
        const first = readGroup(s, skipBlank(s, i));
        const second = first && readGroup(s, skipBlank(s, first[1]));
        if (!second) return null;
        const inner = flatten(second[0]);
        if (inner === null) return null;
        out += inner;
        i = second[1];
      } else if (name === 'mathrm') {
        const at = skipBlank(s, i);
        const g = readGroup(s, at);
        const inner = flatten(g ? g[0] : s.charAt(at));
        if (inner === null || (!g && !s[at])) return null;
        out += inner;
        i = g ? g[1] : at + 1;
      } else if (name === 'frac') {
        const top = readGroup(s, skipBlank(s, i));
        const bottom = top && readGroup(s, skipBlank(s, top[1]));
        if (!bottom || !/^\d+$/.test(top[0].trim()) || !/^\d+$/.test(bottom[0].trim())) return null;
        out += `${top[0].trim()}/${bottom[0].trim()}`;
        i = bottom[1];
      } else if (name === 'begin' || name === 'end') {
        const g = readGroup(s, skipBlank(s, i));
        if (!g) return null;
        i = g[1];
      } else if (name === 'cdot' || name === 'cdotp') out += '·';
      else if (!DROPPED.has(name)) return null;
    } else if (c === '_' || c === '^') {
      out += c;
      i++;
      if (s[i] === '{') {
        const g = readGroup(s, i);
        const inner = g && flatten(g[0]);
        if (!g || inner === null) return null;
        out += `{${inner}}`;
        i = g[1];
      } else if (i < s.length && s[i] !== '\\') out += s[i++];
      else return null;
    } else if (c === '{') {
      const g = readGroup(s, i);
      const inner = g && flatten(g[0]);
      if (!g || inner === null) return null;
      out += inner;
      i = g[1];
    } else if (c === '}') return null;
    else {
      out += c === '−' ? '-' : c;
      i++;
    }
  }
  return out;
}

function splitTop(s: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let from = 0;
  for (let i = 0; i < s.length; i++) {
    if (s[i] === '{') depth++;
    else if (s[i] === '}') depth--;
    else if (s[i] === '+' && depth === 0 && s[i - 1] !== '^') {
      parts.push(s.slice(from, i));
      from = i + 1;
    }
  }
  parts.push(s.slice(from));
  return parts;
}

function readCount(arg: string): number | 'state' | null {
  const m = /^(\d*)(?:\((?:s|l|g|aq|v)\))?$/.exec(arg);
  if (!m || arg === '') return null;
  if (m[1] === '') return 'state';
  const n = Number(m[1]);
  return n > 0 ? n : null;
}

function readCharge(arg: string): number | null {
  const m = /^(\d*)([+-])(\d*)$/.exec(arg);
  if (!m || (m[1] && m[3])) return null;
  const size = Number(m[1] || m[3] || 1);
  return m[2] === '+' ? size : -size;
}

function parseSpecies(s: string): Species | null {
  if (/^e\^\{?-\}?$/.test(s)) return { atoms: {}, charge: -1 };
  let i = 0;
  let charge = 0;
  let charged = false;
  let depth = 0;

  const readArg = (): string | null => {
    if (s[i] === '{') {
      const g = readGroup(s, i);
      if (!g) return null;
      i = g[1];
      return g[0];
    }
    return i < s.length ? s[i++] : null;
  };

  const add = (into: Record<string, number>, from: Record<string, number>, k: number) => {
    for (const [el, n] of Object.entries(from)) into[el] = (into[el] ?? 0) + n * k;
  };

  const atom = (): Record<string, number> | null => {
    let base: Record<string, number>;
    if (s[i] === '(' || s[i] === '[') {
      const closer = s[i] === '(' ? ')' : ']';
      i++;
      depth++;
      const inner = formula();
      depth--;
      if (!inner || s[i] !== closer) return null;
      i++;
      base = inner;
    } else {
      const two = s.slice(i, i + 2);
      const one = s.charAt(i);
      if (/^[A-Z][a-z]$/.test(two) && SYMBOLS.has(two)) {
        base = { [two]: 1 };
        i += 2;
      } else if (/^[A-Z]$/.test(one) && SYMBOLS.has(one)) {
        base = { [one]: 1 };
        i += 1;
      } else return null;
    }
    let n: number | null = null;
    while (s[i] === '_' || s[i] === '^') {
      const kind = s[i++];
      const arg = readArg();
      if (arg === null) return null;
      if (kind === '_') {
        const k = readCount(arg);
        if (k === null || (k !== 'state' && n !== null)) return null;
        if (k !== 'state') n = k;
      } else {
        const z = readCharge(arg);
        if (z === null || charged || depth > 0) return null;
        charged = true;
        charge = z;
      }
    }
    const scaled: Record<string, number> = {};
    add(scaled, base, n ?? 1);
    return scaled;
  };

  const sequence = (): Record<string, number> | null => {
    const total: Record<string, number> = {};
    let any = false;
    while (i < s.length && !')]·.'.includes(s[i])) {
      if (charged) return null;
      STATE.lastIndex = i;
      const state = any ? STATE.exec(s) : null;
      if (state) {
        i += state[0].length;
        continue;
      }
      const a = atom();
      if (!a) return null;
      add(total, a, 1);
      any = true;
    }
    return any ? total : null;
  };

  function formula(): Record<string, number> | null {
    const total: Record<string, number> = {};
    for (let first = true; ; first = false) {
      let k = 1;
      if (!first) {
        const m = /\d+/y;
        m.lastIndex = i;
        const hit = m.exec(s);
        if (hit) {
          k = Number(hit[0]);
          i += hit[0].length;
        }
      }
      const part = sequence();
      if (!part) return null;
      add(total, part, k);
      if (s[i] === '·' || s[i] === '.') i++;
      else return total;
    }
  }

  const atoms = formula();
  if (!atoms || i !== s.length) return null;
  return { atoms, charge };
}

export function parseFormula(tex: string): Species | null {
  const flat = flatten(tex);
  return flat === null || /[→⇌]/.test(flat) ? null : parseSpecies(flat);
}

function parseTerm(raw: string): Term | null {
  const m = /^(\d+\/\d+|\d+(?:\.\d+)?)?([\s\S]+)$/.exec(raw);
  if (!m) return null;
  if (BARE_LETTER.test(m[2]) || (m[1] && /[.·]/.test(m[2]))) return null;
  const species = parseSpecies(m[2]);
  if (!species) return null;
  const [a, b] = (m[1] ?? '1').split('/').map(Number);
  const coef = b === undefined ? a : a / b;
  return coef > 0 ? { coef, species } : null;
}

function parseSide(raw: string): Term[] | null {
  const terms: Term[] = [];
  for (const part of splitTop(raw)) {
    const term = parseTerm(part);
    if (!term) return null;
    terms.push(term);
  }
  return terms;
}

export function parseEquation(tex: string): Equation | null {
  const flat = flatten(tex);
  if (flat === null) return null;
  const sides = flat.split(/[→⇌]/);
  if (sides.length !== 2) return null;
  const left = parseSide(sides[0]);
  const right = parseSide(sides[1]);
  if (!left || !right) return null;
  return { left, right, reversible: flat.includes(REVERSIBLE) };
}

function tally(terms: Term[]) {
  const atoms: Record<string, number> = {};
  let charge = 0;
  for (const { coef, species } of terms) {
    for (const [el, n] of Object.entries(species.atoms)) atoms[el] = (atoms[el] ?? 0) + n * coef;
    charge += species.charge * coef;
  }
  return { atoms, charge };
}

const EPS = 1e-9;

export function isReaction(eq: Equation): boolean {
  const all = [...eq.left, ...eq.right].map((t) => t.species);
  const becomes =
    !eq.reversible &&
    eq.left.length === 1 &&
    eq.right.length === 1 &&
    eq.left[0].coef === 1 &&
    eq.right[0].coef === 1;
  if (becomes) return false;
  return all.some(
    (s) =>
      s.charge !== 0 || Object.keys(s.atoms).length > 1 || Object.values(s.atoms).some((n) => n > 1)
  );
}

export function balanceReport(eq: Equation): BalanceReport {
  const left = tally(eq.left);
  const right = tally(eq.right);
  const elements = [...new Set([...Object.keys(left.atoms), ...Object.keys(right.atoms)])];
  const atoms = elements
    .map((element) => ({
      element,
      left: left.atoms[element] ?? 0,
      right: right.atoms[element] ?? 0,
    }))
    .filter((a) => Math.abs(a.left - a.right) > EPS);
  const charge =
    Math.abs(left.charge - right.charge) > EPS ? { left: left.charge, right: right.charge } : null;
  return { ok: atoms.length === 0 && charge === null, atoms, charge };
}

const num = (n: number) => String(Number(n.toFixed(4)));
const signed = (n: number) => (n > 0 ? `+${num(n)}` : num(n));

export function describeImbalance(report: BalanceReport): string {
  const lines = report.atoms.map((a) => `${a.element}: ${num(a.left)} left, ${num(a.right)} right`);
  if (report.charge)
    lines.push(`charge: ${signed(report.charge.left)} left, ${signed(report.charge.right)} right`);
  return lines.join('; ');
}

export function reactionSpans(text: string): string[] {
  const bare = text.replace(/\$\{[^}]*\}/g, ' ');
  const spans: string[] = [];
  for (const m of bare.matchAll(/\$\$([^$]+)\$\$|\$([^$]+)\$/g)) {
    const span = m[1] ?? m[2];
    if (REACTION_ARROW.test(span)) spans.push(span.trim());
  }
  return spans;
}
