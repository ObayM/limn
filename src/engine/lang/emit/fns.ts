import type { Expr } from '../ast';
import { evalExpr } from '@/engine/expr';
import type { ExprIR } from '@/engine/expr';
import { MAX_EXPR_NODES } from '@/engine/expr/schema';
import { CompileError } from '../errors';
import { asIR, foldIR } from './helpers';

export type Fns = Map<string, { body: ExprIR; kind: 'plot' | 'curve' }>;

const num = (v: number): ExprIR => ({ k: 'num', v });
const bin = (op: '+' | '-' | '*' | '/', l: ExprIR, r: ExprIR): ExprIR => ({ k: 'bin', op, l, r });

// y0 plus each segment's rise times how far through the segment x is. each rise is
// nudged so the running sum lands exactly on the next y; where float rounding still
// misses a data point (a big fall to a small value), a term that is zero elsewhere fixes it
export function plotBody(points: [number, number][]): ExprIR {
  const body = runningSum(points);
  const at = (x: number) => evalExpr(body, { x }) as number;
  return points.reduce<ExprIR>((out, [x, y]) => {
    const off = y - at(x);
    if (off === 0) return out;
    const here: ExprIR = { k: 'bin', op: '==', l: { k: 'id', name: 'x' }, r: num(x) };
    return bin('+', out, bin('*', num(off), here));
  }, body);
}

function runningSum(points: [number, number][]): ExprIR {
  const x: ExprIR = { k: 'id', name: 'x' };
  let body = num(points[0][1]);
  for (let i = 0; i + 1 < points.length; i++) {
    const [[x0, y0], [x1, y1]] = [points[i], points[i + 1]];
    let rise = y1 - y0;
    for (let k = 0; k < 4 && y0 + rise !== y1; k++) rise += y1 - (y0 + rise);
    if (rise === 0) continue;
    const from = x0 === 0 ? x : bin('-', x, num(x0));
    const share = x1 - x0 === 1 ? from : bin('/', from, num(x1 - x0));
    const through: ExprIR = { k: 'call', fn: 'clamp', args: [share, num(0), num(1)] };
    body = bin('+', body, rise === 1 ? through : bin('*', num(rise), through));
  }
  return body;
}

function substitute(e: ExprIR, arg: ExprIR): ExprIR {
  switch (e.k) {
    case 'id':
      return e.name === 'x' ? arg : e;
    case 'un':
      return { ...e, e: substitute(e.e, arg) };
    case 'bin':
      return { ...e, l: substitute(e.l, arg), r: substitute(e.r, arg) };
    case 'call':
      return { ...e, args: e.args.map((a) => substitute(a, arg)) };
    default:
      return e;
  }
}

export function hasCall(e: ExprIR, fns: Fns): boolean {
  switch (e.k) {
    case 'un':
      return hasCall(e.e, fns);
    case 'bin':
      return hasCall(e.l, fns) || hasCall(e.r, fns);
    case 'call':
      return fns.has(e.fn) || e.args.some((a) => hasCall(a, fns));
    default:
      return false;
  }
}

function size(e: ExprIR): number {
  switch (e.k) {
    case 'un':
      return 1 + size(e.e);
    case 'bin':
      return 1 + size(e.l) + size(e.r);
    case 'call':
      return 1 + e.args.reduce((n, a) => n + size(a), 0);
    default:
      return 1;
  }
}

function inline(e: ExprIR, fns: Fns): ExprIR {
  switch (e.k) {
    case 'un':
      return { ...e, e: inline(e.e, fns) };
    case 'bin':
      return { ...e, l: inline(e.l, fns), r: inline(e.r, fns) };
    case 'call': {
      const args = e.args.map((a) => inline(a, fns));
      const fn = fns.get(e.fn);
      return fn ? asIR(foldIR(substitute(fn.body, args[0]))) : { ...e, args };
    }
    default:
      return e;
  }
}

export function expandCalls(e: ExprIR, fns: Fns, ln?: number): ExprIR {
  if (!fns.size || !hasCall(e, fns)) return e;
  const out = inline(e, fns);
  const n = size(out);
  if (n > MAX_EXPR_NODES) {
    const names = [...fns.keys()].filter((name) => hasCall(e, new Map([[name, fns.get(name)!]])));
    throw new CompileError(
      `reading ${names.map((name) => `${name}()`).join(' and ')} here makes an expression of ${n} steps, over the ${MAX_EXPR_NODES} a scene allows. Call it with a plain name, like ${names[0]}(h), or give the plot fewer points`,
      ln
    );
  }
  return out;
}

export function checkFnCall(e: Extract<Expr, { k: 'call' }>, fns: Fns, ln: number): boolean {
  const fn = fns.get(e.fn);
  if (!fn) return false;
  if (e.args.length !== 1)
    throw new CompileError(
      `${e.fn}() takes one value, the x to read the ${fn.kind} at, like ${e.fn}(h); got ${e.args.length}`,
      ln
    );
  return true;
}

export function fnAsName(name: string, fns: Fns | undefined, ln: number): void {
  const fn = fns?.get(name);
  if (fn)
    throw new CompileError(
      `${name} is a ${fn.kind}, not a number. Read its value at some x with ${name}(x), like ${name}(h)`,
      ln
    );
}
