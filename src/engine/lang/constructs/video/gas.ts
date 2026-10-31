import type { Expr, Stmt } from '../../ast';
import { CompileError } from '../../errors';
import { propNames, specOf } from '../../spec';
import { cNum, asIR, evalId, onlyProps, LOOP_ONLY, propNum, propStr } from '../../emit/helpers';
import type { CompileScope } from '../../emit/helpers';
import type { EmitCtx } from '../../emit/ctx';
import type { ParserCtx } from '../../parse/ctx';

export function emitGas(s: Extract<Stmt, { k: 'gas' }>, cScope: CompileScope, ctx: EmitCtx): void {
  if (ctx.circuit || ctx.ir.space?.type !== 'plane')
    throw new CompileError('a gas only works inside a scene plane', s.ln);
  const loop = s.kind === 'loop';
  const gasProps = propNames(specOf('gas'));
  onlyProps(s.props, loop ? gasProps : gasProps.filter((k) => !LOOP_ONLY.includes(k)), 'gas', s.ln);
  const num = (key: string, fallback: number) => propNum(s.props, key, s.ln, cScope) ?? fallback;
  const cond = (key: string) => {
    const e = s.props.get(key);
    return e && e !== true ? asIR(ctx.lowerR(e, cScope, s.ln)) : undefined;
  };
  const pair = (e?: Expr): [number, number] => {
    if (e?.k !== 'tuple' || e.items.length !== 2)
      throw new CompileError('a gas point is (x, y)', s.ln);
    return [cNum(e.items[0], cScope, s.ln), cNum(e.items[1], cScope, s.ln)];
  };
  const id = evalId(s.id, cScope, s.ln);
  const obj: any = { id, type: 'gas', cuts: [] };
  let across: number;
  if (loop) {
    if (s.path?.k !== 'list' || s.path.items.length < 3)
      throw new CompileError('a gas loop needs a list of at least 3 points', s.ln);
    obj.path = s.path.items.map(pair);
    across = num('width', 0);
    if (!(across > 0))
      throw new CompileError('a gas loop needs width:, how thick the wire is', s.ln);
    obj.width = across;
    if (s.props.has('gap')) {
      const gap = num('gap', -1);
      if (!Number.isInteger(gap) || gap < 0 || gap >= obj.path.length)
        throw new CompileError(`gap: is a segment from 0 to ${obj.path.length - 1}`, s.ln);
      obj.gap = gap;
    }
    if (s.props.has('open') && obj.gap === undefined)
      throw new CompileError('open: needs a gap: to open', s.ln);
    const open = cond('open');
    if (open) obj.open = open;
  } else {
    obj.from = pair(s.from);
    obj.to = pair(s.to);
    across = Math.abs(obj.to[1] - obj.from[1]);
    if (!(across > 0) || obj.from[0] === obj.to[0])
      throw new CompileError('a gas band needs two opposite corners', s.ln);
  }
  const seed = s.props.get('seed');
  obj.seed =
    seed && seed !== true
      ? seed.k === 'str'
        ? propStr(s.props, 'seed', cScope)
        : String(cNum(seed, cScope, s.ln))
      : id;
  obj.count = num('count', 50);
  if (!Number.isInteger(obj.count) || obj.count < 1)
    throw new CompileError('count: is a whole number of electrons', s.ln);
  obj.speed = num('speed', loop ? 3 : 0.867 * across);
  obj.free = num('free', 0.35);
  obj.r = num('r', loop ? 6 : 10);
  obj.lattice = num('lattice', loop ? 0 : 1);
  obj.push = num('push', 0.2);
  for (const [key, v] of [
    ['speed', obj.speed],
    ['free', obj.free],
    ['r', obj.r],
  ] as const)
    if (!(v > 0)) throw new CompileError(`${key}: must be more than 0`, s.ln);
  if (obj.lattice < 0) throw new CompileError('lattice: cannot be negative', s.ln);
  for (const key of ['electrons', 'run', 'drift', 'mark'] as const) {
    const c = cond(key);
    if (c) obj[key] = c;
  }
  const show = cond('show');
  if (show) obj.visibleIf = show;
  ctx.ir.objects.push(obj);
}

export function parseGas(p: ParserCtx, ln: number): Stmt {
  p.eat('IDENT', 'gas');
  const id = p.parseId();
  if (p.check('ASSIGN')) {
    p.eat('ASSIGN');
    const e = p.parseExpr();
    if (e.k !== 'arrow') throw new CompileError('gas band must be (x1, y1) -> (x2, y2)', ln);
    const props = p.parsePropsBlock();
    p.endStmt();
    return { k: 'gas', id, kind: 'band', from: e.from, to: e.to, props, ln };
  }
  if (p.at('along')) {
    p.eat('IDENT', 'along');
    const path = p.parseExpr();
    const props = p.parsePropsBlock();
    p.endStmt();
    return { k: 'gas', id, kind: 'loop', path, props, ln };
  }
  const t = p.peek();
  throw new CompileError(`expected "=" or "along" after gas id, got ${t.type}`, t.line, t.col);
}
