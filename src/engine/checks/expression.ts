import { evalExpr, type ExprIR } from '@/engine/expr';
import { parseNumber, withinTolerance } from './number';

const MAX_CHARS = 200;
const SUPERSCRIPT = '⁰¹²³⁴⁵⁶⁷⁸⁹';
const SAMPLES = [0.731, 1.618, -2.414, 3.303, -0.577, 2.236, 0.414, -1.732];
const TOKEN = /\s*(?:(\d+(?:\.\d*)?|\.\d+)|(\p{L}+)|([-+*/^()]))/uy;

type Token = { k: 'num'; v: number } | { k: 'name'; v: string } | { k: 'op'; v: string };

class Unreadable extends Error {}

function tokenize(text: string): Token[] {
  const s = text
    .replace(/−/g, '-')
    .replace(/[×·]/g, '*')
    .replace(/÷/g, '/')
    .replace(
      /[⁰¹²³⁴-⁹⁺⁻]+/g,
      (run) =>
        '^(' +
        [...run].map((c) => (c === '⁻' ? '-' : c === '⁺' ? '+' : SUPERSCRIPT.indexOf(c))).join('') +
        ')'
    )
    .trimEnd();
  const out: Token[] = [];
  TOKEN.lastIndex = 0;
  while (TOKEN.lastIndex < s.length) {
    const m = TOKEN.exec(s);
    if (!m || (m[2] && [...m[2]].length > 1)) throw new Unreadable();
    if (m[1]) out.push({ k: 'num', v: Number(m[1]) });
    else if (m[2]) out.push({ k: 'name', v: m[2] });
    else out.push({ k: 'op', v: m[3] });
  }
  return out;
}

function read(ts: Token[]): ExprIR {
  let i = 0;
  const isOp = (v: string) => ts[i]?.k === 'op' && ts[i].v === v;
  const startsFactor = () => ts[i]?.k === 'name' || isOp('(');

  function sum(): ExprIR {
    let l = product();
    while (isOp('+') || isOp('-')) {
      const op = ts[i++].v as '+' | '-';
      l = { k: 'bin', op, l, r: product() };
    }
    return l;
  }
  function product(): ExprIR {
    let l = signed();
    for (;;) {
      if (isOp('*') || isOp('/')) {
        const op = ts[i++].v as '*' | '/';
        l = { k: 'bin', op, l, r: signed() };
      } else if (startsFactor()) l = { k: 'bin', op: '*', l, r: power() };
      else return l;
    }
  }
  function signed(): ExprIR {
    if (isOp('-') || isOp('+')) {
      const op = ts[i++].v as '-' | '+';
      return { k: 'un', op, e: signed() };
    }
    return power();
  }
  function power(): ExprIR {
    const base = atom();
    if (!isOp('^')) return base;
    i++;
    return { k: 'bin', op: '^', l: base, r: signed() };
  }
  function atom(): ExprIR {
    const t = ts[i++];
    if (t?.k === 'num') return { k: 'num', v: t.v };
    if (t?.k === 'name') return { k: 'id', name: t.v };
    if (t?.v !== '(') throw new Unreadable();
    const inner = sum();
    if (!isOp(')')) throw new Unreadable();
    i++;
    return inner;
  }

  const e = sum();
  if (i !== ts.length) throw new Unreadable();
  return e;
}

export function parseTypedExpr(text: string): ExprIR | null {
  if (text.length > MAX_CHARS) return null;
  try {
    return read(tokenize(text));
  } catch (err) {
    if (err instanceof Unreadable) return null;
    throw err;
  }
}

export function exprNames(e: ExprIR, out = new Set<string>()): Set<string> {
  if (e.k === 'id') out.add(e.name);
  else if (e.k === 'un') exprNames(e.e, out);
  else if (e.k === 'bin') {
    exprNames(e.l, out);
    exprNames(e.r, out);
  } else if (e.k === 'call') e.args.forEach((a) => exprNames(a, out));
  return out;
}

const valueAt = (e: ExprIR, scope: Record<string, number>) => {
  const v = evalExpr(e, scope);
  return typeof v === 'number' ? v : NaN;
};

export function sameExpr(a: ExprIR, b: ExprIR): boolean {
  const names = [...exprNames(b, exprNames(a))];
  let compared = 0;
  for (let i = 0; i < SAMPLES.length; i++) {
    const scope = Object.fromEntries(
      names.map((n, j) => [n, SAMPLES[(i + 3 * j) % SAMPLES.length] + j / 7])
    );
    const x = valueAt(a, scope);
    const y = valueAt(b, scope);
    if (!Number.isFinite(x) && !Number.isFinite(y)) continue;
    if (!(Math.abs(x - y) <= 1e-9 * Math.max(1, Math.abs(x), Math.abs(y)))) return false;
    compared++;
  }
  return compared >= 3;
}

export function leftoverExpr(v: unknown, unit?: string): ExprIR | null {
  if (typeof v !== 'string' || !Number.isNaN(parseNumber(v))) return null;
  const text = v.trim();
  if (unit && text.endsWith(unit) && !Number.isNaN(parseNumber(text.slice(0, -unit.length))))
    return null;
  const e = parseTypedExpr(text);
  return e && exprNames(e).size ? e : null;
}

type Numeric = { tolerance: number; relTolerance?: number; unit?: string };
type WrongLine = { value?: number; expr?: ExprIR };

export function wrongHit(ex: Numeric, v: unknown): (w: WrongLine) => boolean {
  const n = parseNumber(v);
  const typed = leftoverExpr(v, ex.unit);
  return (w) =>
    w.expr
      ? typed !== null && sameExpr(typed, w.expr)
      : w.value !== undefined && withinTolerance(n, w.value, ex);
}
