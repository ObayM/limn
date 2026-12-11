import type { Expr, PropMap, Stmt, Branch } from '../ast';
import type { SceneIR } from '@/engine/ir/types';
import { evalExpr, ExprError, BUILTINS, BUILTIN_NAMES, CONSTS } from '@/engine/expr';
import type { ExprIR, NumExpr, UnOp, BinOp, Value, Scope } from '@/engine/expr';
import { lex } from '../lexer';
import { parseExprTokens } from '../parse/core';
import { CompileError } from '../errors';
import { OrbitalError, parseSpecies, unpaired, momentValue } from '@/engine/chem/orbitals';
import { propNames, propsOf, shownType, specOf } from '../spec';
import type { PropSpec } from '../spec';
import type { Fns } from './fns';

export type CompileScope = Record<string, number | boolean | ExprIR>;
export type Macros = Map<string, { params: string[]; body: Stmt[] }>;

const SPECIES_CALLS: Record<string, (text: string) => number> = {
  unpaired: (text) => unpaired(parseSpecies(text)),
  moment: (text) => momentValue(parseSpecies(text)),
};

export const unknownFunction = (fn: string): string =>
  fn in SPECIES_CALLS
    ? `${fn}() only works in expect: and the other values the compiler works out itself, not in anything the student sees change`
    : `unknown function "${fn}"${suggest(fn, BUILTIN_NAMES)}`;

function speciesCall(expr: Extract<Expr, { k: 'call' }>): ExprIR {
  const [arg] = expr.args;
  if (expr.args.length !== 1 || arg.k !== 'str' || arg.fstr)
    throw new CompileError(`${expr.fn}() takes one quoted species, like ${expr.fn}("Fe3+")`);
  try {
    return { k: 'num', v: SPECIES_CALLS[expr.fn](arg.v) };
  } catch (e) {
    if (e instanceof OrbitalError) throw new CompileError(`${expr.fn}("${arg.v}"): ${e.message}`);
    throw e;
  }
}

// parser Expr → ExprIR for the evaluable subset. tuple/list/dict/arrow are
// compile-time shapes the emitter destructures itself — they never evaluate.
export function toExprIR(expr: Expr): ExprIR {
  switch (expr.k) {
    case 'num':
      return { k: 'num', v: expr.v };
    case 'bool':
      return { k: 'bool', v: expr.v };
    case 'str':
      return { k: 'str', v: expr.v };
    case 'id':
      return { k: 'id', name: expr.name };
    case 'un':
      return { k: 'un', op: expr.op as UnOp, e: toExprIR(expr.e) };
    case 'bin':
      return { k: 'bin', op: expr.op as BinOp, l: toExprIR(expr.l), r: toExprIR(expr.r) };
    case 'call':
      if (expr.fn in SPECIES_CALLS) return speciesCall(expr);
      return { k: 'call', fn: expr.fn, args: expr.args.map(toExprIR) };
    default:
      throw new CompileError(`cannot evaluate "${expr.k}" at compile time`);
  }
}

export const isLive = (v: number | boolean | ExprIR | undefined): v is ExprIR =>
  typeof v === 'object';

export const fixedName = (name: string, scope: CompileScope): boolean =>
  name in scope ? !isLive(scope[name]) : name in CONSTS;

export const fixedIn = (expr: Expr, scope: CompileScope): boolean =>
  freeIds(expr).every((n) => fixedName(n, scope));

const liveMessage = (name: string) =>
  `"${name}" changes as the scene runs, so it can't be used here; this needs a number fixed when the lesson compiles`;

export type LiveHint = (name: string) => string;

function refuseLive(tree: ExprIR, scope: CompileScope, ln?: number, hint?: LiveHint): void {
  const name = irNames(tree).find((n) => n in scope && isLive(scope[n]));
  if (name !== undefined) throw new CompileError((hint ?? liveMessage)(name), ln);
}

export function compileEval(expr: Expr, scope: CompileScope, ln?: number): number | boolean {
  let v;
  try {
    const tree = toExprIR(expr);
    refuseLive(tree, scope, ln);
    v = evalExpr(tree, scope as Scope);
  } catch (e) {
    if (e instanceof ExprError) throw new CompileError(e.message, ln);
    throw e;
  }
  if (typeof v === 'string') throw new CompileError(`cannot use a string here`, ln);
  return v;
}

export function bindValue(
  expr: Expr,
  cScope: CompileScope,
  ln: number,
  lowerR: (expr: Expr, cScope: CompileScope, ln: number) => NumExpr
): number | boolean | ExprIR {
  if (fixedIn(expr, cScope)) return compileEval(expr, cScope, ln);
  return lowerR(expr, cScope, ln);
}

// tiny levenshtein so typos get a "did you mean" hint
export function lev(a: string, b: string): number {
  const dp: number[][] = Array.from({ length: a.length + 1 }, (_, i) => {
    const row = new Array<number>(b.length + 1).fill(0);
    row[0] = i;
    return row;
  });
  for (let j = 1; j <= b.length; j++) dp[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      dp[i][j] = Math.min(
        dp[i - 1][j] + 1,
        dp[i][j - 1] + 1,
        dp[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)
      );
    }
  }
  return dp[a.length][b.length];
}

export function suggest(name: string, cands: Iterable<string>): string {
  let best = '';
  let bestD = Infinity;
  for (const c of cands) {
    const d = lev(name, c);
    if (d < bestD) {
      best = c;
      bestD = d;
    }
  }
  // bestD < name.length keeps single-char typos from matching random single-char names
  return best && bestD <= 2 && bestD < name.length ? ` — did you mean "${best}"?` : '';
}

export function notDefined(name: string, cands: Iterable<string>): string {
  const all = [...cands];
  const per = name === 'Req' || name === 'short' ? all.find((c) => c.startsWith(`${name}_`)) : null;
  if (per)
    return `"${name}" is ambiguous with more than one circuit on the slide; write ${name}_<battery id>, like ${per}`;
  return `"${name}" is not defined here${suggest(name, all)}`;
}

export function freeIds(e: Expr): string[] {
  switch (e.k) {
    case 'id':
      return [e.name];
    case 'un':
      return freeIds(e.e);
    case 'bin':
      return [...freeIds(e.l), ...freeIds(e.r)];
    case 'call':
      return e.args.flatMap(freeIds);
    case 'tuple':
    case 'list':
      return e.items.flatMap(freeIds);
    default:
      return [];
  }
}

export function treeAt(expr: Expr, ln: number): ExprIR {
  try {
    return toExprIR(expr);
  } catch (e) {
    if (e instanceof CompileError) throw new CompileError(e.message, ln);
    throw e;
  }
}

// compile-time positions (loop bounds, param inits, prop numbers...) must fully
// resolve against the compile scope — unknowns are errors now, not silent zeros
export function checkCompileIds(
  tree: ExprIR,
  scope: CompileScope,
  ln: number,
  hint?: LiveHint
): void {
  refuseLive(tree, scope, ln, hint);
  const walk = (e: ExprIR): void => {
    switch (e.k) {
      case 'id':
        if (!(e.name in scope) && !(e.name in CONSTS)) {
          const cands = [...Object.keys(scope), ...Object.keys(CONSTS)];
          throw new CompileError(
            `"${e.name}" is not a compile-time value here${suggest(e.name, cands)}`,
            ln
          );
        }
        return;
      case 'un':
        return walk(e.e);
      case 'bin':
        walk(e.l);
        walk(e.r);
        return;
      case 'call':
        if (!(e.fn in BUILTINS)) {
          throw new CompileError(unknownFunction(e.fn), ln);
        }
        e.args.forEach(walk);
        return;
      default:
        return;
    }
  };
  walk(tree);
}

export function cNum(expr: Expr, scope: CompileScope, ln: number, hint?: LiveHint): number {
  const tree = treeAt(expr, ln);
  checkCompileIds(tree, scope, ln, hint);
  let v: Value;
  try {
    v = evalExpr(tree, scope as Scope);
  } catch (e) {
    if (e instanceof ExprError) throw new CompileError(e.message, ln);
    throw e;
  }
  if (typeof v === 'string') throw new CompileError('expected a number, got a string', ln);
  return typeof v === 'boolean' ? (v ? 1 : 0) : v;
}

// substitute compile-time bindings (loop vars, lets, macro params) into the
// tree so the IR never references them — they don't exist at runtime
export function lowerTree(expr: Expr, cScope: CompileScope): ExprIR {
  switch (expr.k) {
    case 'id': {
      if (expr.name in cScope) {
        const v = cScope[expr.name];
        if (isLive(v)) return v;
        return typeof v === 'boolean' ? { k: 'bool', v } : { k: 'num', v };
      }
      return { k: 'id', name: expr.name };
    }
    case 'num':
      return { k: 'num', v: expr.v };
    case 'bool':
      return { k: 'bool', v: expr.v };
    case 'str':
      return { k: 'str', v: expr.v };
    case 'un':
      return { k: 'un', op: expr.op as UnOp, e: lowerTree(expr.e, cScope) };
    case 'bin':
      return {
        k: 'bin',
        op: expr.op as BinOp,
        l: lowerTree(expr.l, cScope),
        r: lowerTree(expr.r, cScope),
      };
    case 'call':
      if (expr.fn in SPECIES_CALLS) throw new CompileError(unknownFunction(expr.fn));
      return { k: 'call', fn: expr.fn, args: expr.args.map((a) => lowerTree(a, cScope)) };
    default:
      throw new CompileError(`cannot use a ${expr.k} as a runtime expression`);
  }
}

export const asIR = (n: NumExpr): ExprIR => (typeof n === 'number' ? { k: 'num', v: n } : n);

// bottom-up constant folding: children first, then the node. pure math becomes
// a plain number in the IR; anything referencing state stays a tree.
export function foldIR(e: ExprIR): NumExpr {
  let node: ExprIR = e;
  if (e.k === 'un') node = { ...e, e: asIR(foldIR(e.e)) };
  else if (e.k === 'bin') node = { ...e, l: asIR(foldIR(e.l)), r: asIR(foldIR(e.r)) };
  else if (e.k === 'call') node = { ...e, args: e.args.map((a) => asIR(foldIR(a))) };
  try {
    const v = evalExpr(node, {});
    // JSON can't carry Infinity/NaN, so non-finite results stay as trees
    if (typeof v === 'number') return Number.isFinite(v) ? v : node;
    if (typeof v === 'boolean') return { k: 'bool', v };
    return node;
  } catch {
    return node;
  }
}

export function lower(expr: Expr, cScope: CompileScope): NumExpr {
  return foldIR(lowerTree(expr, cScope));
}

// sci() and sig() say how a value is written, so inside text the call has to
// survive folding even when its arguments are constants
export function lowerShown(expr: Expr, cScope: CompileScope): ExprIR {
  if (expr.k !== 'call' || !['sci', 'sig', 'fixed'].includes(expr.fn))
    return asIR(lower(expr, cScope));
  return { k: 'call', fn: expr.fn, args: expr.args.map((a) => asIR(lower(a, cScope))) };
}

export function cBool(expr: Expr, scope: CompileScope, ln: number, hint?: LiveHint): boolean {
  const tree = treeAt(expr, ln);
  checkCompileIds(tree, scope, ln, hint);
  try {
    const v = evalExpr(tree, scope as Scope);
    return typeof v === 'string' ? v !== '' : Boolean(v);
  } catch (e) {
    if (e instanceof ExprError) throw new CompileError(e.message, ln);
    throw e;
  }
}

export function ser(expr: Expr, cScope: CompileScope, ln?: number): string {
  switch (expr.k) {
    case 'num':
      return String(expr.v);
    case 'bool':
      return expr.v ? 'true' : 'false';
    case 'str':
      return expr.v;
    case 'id': {
      if (expr.name in cScope) {
        const v = cScope[expr.name];
        if (isLive(v))
          throw new CompileError(
            `"${expr.name}" stands for an expression; a drag target has to be a param written by name`,
            ln
          );
        return typeof v === 'number' ? niceNum(v) : String(v);
      }
      return expr.name;
    }
    case 'un': {
      const op = expr.op === 'not' ? '!' : expr.op;
      return `(${op}${ser(expr.e, cScope, ln)})`;
    }
    case 'bin': {
      const l = ser(expr.l, cScope, ln);
      const r = ser(expr.r, cScope, ln);
      const op = expr.op === 'and' ? '&&' : expr.op === 'or' ? '||' : expr.op;
      return `(${l}${op}${r})`;
    }
    case 'call':
      return `${expr.fn}(${expr.args.map((a) => ser(a, cScope, ln)).join(',')})`;
    case 'tuple':
      return expr.items.map((i) => ser(i, cScope, ln)).join(',');
    default:
      throw new CompileError(`cannot serialize "${expr.k}" as a runtime expression`);
  }
}

export function evalFstr(raw: string, cScope: CompileScope): string {
  return raw.replace(/\{([^}]+)\}/g, (_, e: string) => {
    try {
      // the {} fragment is raw source — parse it properly, no string eval
      const v = compileEval(parseExprTokens(lex(e.trim())), cScope);
      const num = typeof v === 'boolean' ? (v ? 1 : 0) : v;
      if (Number.isFinite(num)) return niceNum(num);
    } catch {}
    return '${' + e + '}';
  });
}

function refuseLiveId(raw: string, cScope: CompileScope, ln: number): void {
  for (const part of raw.match(/\{[^}]+\}/g) ?? []) {
    let frag: Expr;
    try {
      frag = parseExprTokens(lex(part.slice(1, -1).trim()));
    } catch {
      continue;
    }
    const name = freeIds(frag).find((n) => !fixedName(n, cScope));
    if (name === undefined) continue;
    if (name in cScope)
      throw new CompileError(
        `an id is fixed when the lesson compiles, so it can't read "${name}", which changes as the scene runs`,
        ln
      );
    const fixed = Object.keys(cScope).filter((n) => fixedName(n, cScope));
    throw new CompileError(
      `an id is fixed when the lesson compiles, and "${name}" isn't a compile-time value here${suggest(name, fixed)}`,
      ln
    );
  }
}

export function evalId(expr: Expr, cScope: CompileScope, ln: number): string {
  if (expr.k === 'id') return expr.name;
  if (expr.k === 'str') {
    if (expr.fstr) refuseLiveId(expr.v, cScope, ln);
    return expr.fstr ? evalFstr(expr.v, cScope) : expr.v;
  }
  throw new CompileError('expected an identifier or string as object id', ln);
}

export function parseSnap(expr: Expr, ln: number): number | [number, number] | 'grid' {
  if (expr.k === 'id' && expr.name === 'grid') return 'grid';
  if (expr.k === 'num') return expr.v;
  if (expr.k === 'tuple' && expr.items.length === 2) {
    const [a, b] = expr.items;
    if (a.k === 'num' && b.k === 'num') return [a.v, b.v];
  }
  throw new CompileError('snap must be a number, (number, number), or grid', ln);
}

export const DRAG3_AXES = ['x', 'y', 'z', 'xy', 'xz', 'yz'];

// a prop nobody reads used to vanish from the IR without a word, so a typo or
// a feature that doesn't exist looked like it compiled
export function onlyProps(
  props: PropMap,
  known: readonly string[],
  what: string,
  ln: number
): void {
  for (const key of props.keys()) {
    if (!known.includes(key))
      throw new CompileError(`${what} has no "${key}" property${suggest(key, known)}`, ln);
  }
}

const KIND_WORDS: Record<string, string> = {
  num: 'a number',
  bool: 'true or false',
  str: 'a string',
  id: 'a name',
  bin: 'an expression',
  un: 'an expression',
  call: 'an expression',
  tuple: 'a tuple',
  list: 'a list',
  dict: 'a { ... } block',
  arrow: 'an arrow',
};

function fitsType(type: PropSpec['type'], v: Expr): boolean {
  if (typeof type !== 'string')
    return (
      (v.k === 'id' && type.enum.includes(v.name)) || (v.k === 'str' && type.enum.includes(v.v))
    );
  switch (type) {
    case 'num':
      return !['str', 'list', 'dict', 'arrow', 'tuple'].includes(v.k);
    case 'str':
      return v.k === 'str';
    case 'color':
    case 'id':
      return v.k === 'id' || v.k === 'str';
    case 'flag':
      return !['str', 'num', 'list', 'dict', 'tuple', 'arrow'].includes(v.k);
    case 'pair':
    case 'triple':
      return v.k === 'tuple' && v.items.length === (type === 'pair' ? 2 : 3);
    case 'point':
      return v.k === 'tuple' && (v.items.length === 2 || v.items.length === 3);
    case 'list':
      return v.k === 'list';
    case 'dict':
      return v.k === 'dict';
    default:
      return true;
  }
}

// a prop the spec knows, written in a shape its type can't take, used to be read as absent
export function known(keyword: string, props: PropMap, ln: number): void {
  const spec = specOf(keyword);
  onlyProps(props, propNames(spec), keyword, ln);
  for (const p of propsOf(spec)) {
    const v = props.get(p.name);
    if (v === undefined) continue;
    if (p.type === 'flag') {
      if (v !== true && v.k === 'bool') {
        if (v.v) props.set(p.name, true);
        else props.delete(p.name);
        continue;
      }
    } else if (v === true) {
      throw new CompileError(`${keyword} ${p.name}: needs a value (${p.doc ?? shownType(p)})`, ln);
    }
    if (v !== true && !fitsType(p.type, v))
      throw new CompileError(
        `${keyword} ${p.name}: takes ${shownType(p)}, not ${KIND_WORDS[v.k]}`,
        ln
      );
  }
}

export const LOOP_ONLY = ['width', 'gap', 'open'];

export function propNum(
  props: PropMap,
  key: string,
  ln: number,
  cScope: CompileScope = {}
): number | undefined {
  const v = props.get(key);
  if (v == null || v === true) return undefined;
  if (v.k === 'list' || v.k === 'dict' || v.k === 'arrow' || v.k === 'tuple') {
    throw new CompileError(`prop "${key}" must be a number`, ln);
  }
  return cNum(v, cScope, ln);
}

export function propPair(
  props: PropMap,
  key: string,
  ln: number,
  cScope: CompileScope = {}
): [number, number] | undefined {
  const v = props.get(key);
  if (v == null || v === true) return undefined;
  if (v.k !== 'tuple' || v.items.length !== 2)
    throw new CompileError(`prop "${key}" must be (x, y)`, ln);
  return [cNum(v.items[0], cScope, ln), cNum(v.items[1], cScope, ln)];
}

export function propStr(props: PropMap, key: string, cScope: CompileScope): string | undefined {
  const v = props.get(key);
  if (v == null || v === true) return undefined;
  if (v.k === 'str') return v.fstr ? evalFstr(v.v, cScope) : v.v;
  if (v.k === 'id') return v.name;
  return ser(v, cScope);
}

export function propDict(
  props: PropMap,
  key: string,
  ln: number
): Record<string, number | boolean> | undefined {
  const v = props.get(key);
  if (v == null) return undefined;
  if (v === true || v.k !== 'dict')
    throw new CompileError(`prop "${key}" must be a { key: value } dict`, ln);
  const out: Record<string, number | boolean> = {};
  for (const [k, e] of v.entries) {
    if (e.k === 'bool') {
      out[k] = e.v;
      continue;
    }
    out[k] = cNum(e, {}, ln);
  }
  return out;
}

export function showmeDict(v: Expr | true | undefined, ln: number) {
  if (v == null) return undefined;
  if (v === true || v.k !== 'dict')
    throw new CompileError('prop "showme" must be a { key: value } dict', ln);
  const out: Record<string, number | boolean | string> = {};
  for (const [k, e] of v.entries) out[k] = e.k === 'str' || e.k === 'bool' ? e.v : cNum(e, {}, ln);
  return out;
}

export function niceNum(v: number): string {
  return String(Math.round(v * 1e9) / 1e9);
}

export type Attention = { ids: string[]; key: string; ln: number };

export type PaneLink = {
  shared?: SceneIR['state'];
  stateOnly?: boolean;
  attention?: Attention[];
  derived?: string[];
  circuits?: number;
  partIds?: Map<string, number>;
  fns?: Fns;
};

export const DECLARING = new Set([
  'let',
  'def',
  'for_s',
  'if_s',
  'call_s',
  'scene',
  'param',
  'bool_d',
  'choice_d',
]);

export function isClock(def: SceneIR['state'][string] | undefined): boolean {
  return def?.type === 'number' && def.clock !== undefined;
}

export function clockRead(e: ExprIR, state: SceneIR['state']): string | undefined {
  return irNames(e).find((name) => isClock(state[name]));
}

export function irNames(e: ExprIR): string[] {
  if (e.k === 'id') return [e.name];
  if (e.k === 'un') return irNames(e.e);
  if (e.k === 'bin') return [...irNames(e.l), ...irNames(e.r)];
  if (e.k === 'call') return e.args.flatMap(irNames);
  return [];
}

export function pStr(props: PropMap, key: string): string | undefined {
  const v = props.get(key);
  if (v && v !== true && v.k === 'str') return v.v;
  return undefined;
}

export function pBool(props: PropMap, key: string): boolean | undefined {
  const v = props.get(key);
  if (v === true) return true;
  if (v && v.k === 'bool') return v.v;
  return undefined;
}

export function pIdOrStr(props: PropMap, key: string): string | undefined {
  const v = props.get(key);
  if (!v || v === true) return undefined;
  if (v.k === 'id') return v.name;
  if (v.k === 'str') return v.v;
  return undefined;
}

export function pEnum<T extends string>(
  props: PropMap,
  key: string,
  allowed: readonly T[],
  ln: number
): T | undefined {
  const v = pStr(props, key);
  if (v === undefined) return undefined;
  if (!allowed.includes(v as T)) {
    throw new CompileError(
      `${key} must be one of ${allowed.join(', ')}, got "${v}"${suggest(v, allowed)}`,
      ln
    );
  }
  return v as T;
}

export function pStrList(props: PropMap, key: string): string[] | undefined {
  const v = props.get(key);
  if (v && v !== true && v.k === 'list') {
    return v.items.map((e) => (e.k === 'str' ? e.v : ''));
  }
  return undefined;
}

export const branchIR = (b: Branch) => ({ slide: b.slide, ...(b.retry && { retry: true }) });

export function slug(s: string): string {
  return s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

export function notAConstant(name: string, ln: number, what = 'this state'): void {
  if (name in CONSTS)
    throw new CompileError(
      `"${name}" is the built-in constant ${Number(CONSTS[name].toFixed(3))}, and the constant wins wherever the name is used. give ${what} another name`,
      ln
    );
}
