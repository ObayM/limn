import type { BinOp, ExprIR, NumExpr } from '@/engine/expr';
import { CompileError } from '../errors';
import { asIR, foldIR, irNames } from './helpers';

export interface Move {
  dim: 2 | 3;
  at?: NumExpr[];
  origin?: NumExpr[];
  scale?: NumExpr;
  turn?: NumExpr[];
}

type Turn = [NumExpr, NumExpr];

export interface Frame {
  dim: 2 | 3;
  at?: NumExpr[];
  pivot?: NumExpr[];
  scale?: NumExpr;
  deg?: NumExpr;
  spin: (Turn | undefined)[];
  turns: boolean;
}

type Obj = Record<string, any>;

const bin = (op: BinOp, l: NumExpr, r: NumExpr): NumExpr =>
  foldIR({ k: 'bin', op, l: asIR(l), r: asIR(r) });
const add = (a: NumExpr, b: NumExpr): NumExpr => (a === 0 ? b : b === 0 ? a : bin('+', a, b));
const neg = (a: NumExpr): NumExpr => (typeof a === 'number' ? -a : { k: 'un', op: '-', e: a });
const sub = (a: NumExpr, b: NumExpr): NumExpr => (b === 0 ? a : a === 0 ? neg(b) : bin('-', a, b));
const mul = (a: NumExpr, b: NumExpr): NumExpr =>
  a === 0 || b === 0 ? 0 : a === 1 ? b : b === 1 ? a : bin('*', a, b);

const clean = (v: number): number => [0, 1, -1].find((t) => Math.abs(v - t) < 1e-12) ?? v;

function trig(deg: NumExpr): Turn {
  if (typeof deg === 'number') {
    const r = (deg * Math.PI) / 180;
    return [clean(Math.cos(r)), clean(Math.sin(r))];
  }
  const rad: ExprIR = { k: 'call', fn: 'rad', args: [deg] };
  return [
    foldIR({ k: 'call', fn: 'cos', args: [rad] }),
    foldIR({ k: 'call', fn: 'sin', args: [rad] }),
  ];
}

export function frameOf(m: Move): Frame {
  const turn = m.turn?.some((d) => d !== 0) ? m.turn : undefined;
  const spin = m.dim === 2 ? [] : (turn ?? []).map((d) => (d === 0 ? undefined : trig(d)));
  const deg = m.dim === 2 ? turn?.[0] : undefined;
  if (deg !== undefined) spin.push(trig(deg));
  return {
    dim: m.dim,
    at: m.at,
    pivot: m.scale !== undefined || turn ? m.origin : undefined,
    scale: m.scale,
    deg,
    spin,
    turns: turn !== undefined,
  };
}

function turn(f: Frame, v: NumExpr[]): NumExpr[] {
  if (f.dim === 2) {
    const t = f.spin[0];
    if (!t) return v;
    const [x, y] = v;
    return [sub(mul(t[0], x), mul(t[1], y)), add(mul(t[1], x), mul(t[0], y))];
  }
  let [x, y, z] = v;
  const [rx, ry, rz] = f.spin;
  if (rx) [y, z] = [sub(mul(rx[0], y), mul(rx[1], z)), add(mul(rx[1], y), mul(rx[0], z))];
  if (ry) [x, z] = [add(mul(ry[0], x), mul(ry[1], z)), sub(mul(ry[0], z), mul(ry[1], x))];
  if (rz) [x, y] = [sub(mul(rz[0], x), mul(rz[1], y)), add(mul(rz[1], x), mul(rz[0], y))];
  return [x, y, z];
}

export function place(f: Frame, p: NumExpr[]): NumExpr[] {
  let v = f.pivot ? p.map((c, i) => sub(c, f.pivot![i])) : p;
  v = turn(f, v);
  const k = f.scale;
  if (k !== undefined) v = v.map((c) => mul(c, k));
  return v.map((c, i) => add(add(c, f.pivot?.[i] ?? 0), f.at?.[i] ?? 0));
}

const grow = (f: Frame, n: NumExpr): NumExpr => (f.scale === undefined ? n : mul(n, f.scale));
const swing = (f: Frame, n: NumExpr): NumExpr => (f.deg === undefined ? n : add(n, f.deg));

function renameId(e: ExprIR, from: string, to: string): ExprIR {
  switch (e.k) {
    case 'id':
      return e.name === from ? { k: 'id', name: to } : e;
    case 'un':
      return { ...e, e: renameId(e.e, from, to) };
    case 'bin':
      return { ...e, l: renameId(e.l, from, to), r: renameId(e.r, from, to) };
    case 'call':
      return { ...e, args: e.args.map((a) => renameId(a, from, to)) };
    default:
      return e;
  }
}

const KEYS: Record<number, string[][]> = {
  2: [
    ['x', 'y'],
    ['x1', 'y1'],
    ['x2', 'y2'],
    ['tx', 'ty'],
    ['ax', 'ay'],
    ['bx', 'by'],
  ],
  3: [
    ['x', 'y', 'z'],
    ['x1', 'y1', 'z1'],
    ['x2', 'y2', 'z2'],
    ['ax', 'ay', 'az'],
    ['bx', 'by', 'bz'],
  ],
};

function moveKeys(f: Frame, o: Obj, keys: string[][]): void {
  for (const k of keys) {
    const p = place(
      f,
      k.map((key) => o[key])
    );
    k.forEach((key, i) => (o[key] = p[i]));
  }
}

export function lowerObject(
  f: Frame,
  o: Obj,
  xDomain: [number, number],
  lines: WeakMap<object, number>,
  ln: number
): void {
  const refuse = (what: string): never => {
    throw new CompileError(what, lines.get(o) ?? ln);
  };
  const keys = (...names: string[]) => KEYS[f.dim].filter((k) => names.includes(k[0]));
  const rotated = (what: string) => {
    if (f.turns) refuse(`${what} stays level, so it can't sit in a group that rotates`);
  };
  switch (o.type) {
    case 'repeat':
      for (const c of o.body) lowerObject(f, c, xDomain, lines, ln);
      return;
    case 'point':
    case 'point3':
      if (o.draggable)
        refuse(
          "drag: inside a group that moves isn't supported yet, keep the point outside the group"
        );
      moveKeys(f, o, keys('x'));
      return;
    case 'label':
      moveKeys(f, o, keys('x'));
      return;
    case 'atom':
      moveKeys(f, o, keys('x'));
      o.unit = grow(f, o.unit);
      return;
    case 'ball3':
      moveKeys(f, o, keys('x'));
      o.r = grow(f, o.r);
      return;
    case 'label3':
      if (o.fixed)
        refuse("a fixed label3 sits in the frame, so it can't sit in a group that moves");
      moveKeys(f, o, keys('x'));
      return;
    case 'line':
      if (o.x1 == null)
        refuse(
          "a line given by through: and slope: can't sit in a group that moves, give it two points"
        );
      moveKeys(f, o, keys('x1', 'x2'));
      return;
    case 'vector':
    case 'brace':
    case 'dimension':
    case 'segment3':
      moveKeys(f, o, keys('x1', 'x2'));
      return;
    case 'polygon':
    case 'polygon3':
      o.points = o.points.map((p: NumExpr[]) => place(f, p));
      return;
    case 'rect':
      moveKeys(f, o, keys('x'));
      o.w = grow(f, o.w);
      o.h = grow(f, o.h);
      if (f.deg !== undefined) o.rotate = o.rotate == null ? f.deg : add(o.rotate, f.deg);
      return;
    case 'circle':
      moveKeys(f, o, keys('x'));
      o.r = grow(f, o.r);
      return;
    case 'arc':
      moveKeys(f, o, keys('x'));
      o.r = grow(f, o.r);
      o.start = swing(f, o.start);
      o.end = swing(f, o.end);
      return;
    case 'curve': {
      if (o.where !== undefined)
        refuse("where: on a curve can't sit in a group that moves, split it into two curves");
      if (o.xExpr === undefined) {
        const expr = asIR(o.expr);
        if (irNames(expr).includes('t'))
          refuse(
            "a curve in a group that moves is drawn over t, so it can't read a param called t, rename the param"
          );
        o.xExpr = { k: 'id', name: 't' };
        o.yExpr = renameId(expr, 'x', 't');
        o.tDomain = [...xDomain];
        delete o.expr;
      }
      [o.xExpr, o.yExpr] = place(f, [o.xExpr, o.yExpr]);
      return;
    }
    case 'area':
    case 'gas':
      refuse(
        `${o.type} can't sit in a group that moves, draw it as a ${o.type === 'area' ? 'polygon or a curve' : 'separate scene'} instead`
      );
      return;
    case 'image':
      rotated('an image');
      moveKeys(f, o, keys('x'));
      o.w = grow(f, o.w);
      o.h = grow(f, o.h);
      return;
    case 'highlight':
      rotated('a highlight');
      moveKeys(f, o, keys('x1', 'x2'));
      return;
    case 'slope':
      rotated("a slope's triangle");
      moveKeys(f, o, keys('x1', 'x2'));
      return;
    case 'callout':
      moveKeys(f, o, keys('x', 'tx'));
      return;
    case 'angle':
      moveKeys(f, o, keys('x', 'ax', 'bx'));
      return;
    case 'plane3': {
      const through = place(f, o.through);
      o.through = [through[0], through[1], through[2]];
      [o.nx, o.ny, o.nz] = turn(f, [o.nx, o.ny, o.nz]);
      if (f.scale === undefined) return;
      if (typeof f.scale !== 'number')
        refuse("a plane3 keeps one size, so its group's scale can't read a param");
      o.size = (o.size ?? 3) * (f.scale as number);
      return;
    }
    case 'arc3':
      moveKeys(f, o, keys('x', 'ax', 'bx'));
      if (o.r !== undefined) o.r = grow(f, o.r);
      return;
    default:
      refuse(`${o.type} can't sit in a group`);
  }
}
