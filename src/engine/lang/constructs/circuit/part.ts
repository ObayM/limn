import type { Stmt, Expr, PartKind } from '../../ast';
import { CompileError } from '../../errors';
import { cBool, cNum, evalId, known, propNum, propStr } from '../../emit/helpers';
import type { CompileScope } from '../../emit/helpers';
import { nodeKey } from '@/engine/circuit/parts';
import type { EmitCtx } from '../../emit/ctx';
import type { ParserCtx } from '../../parse/ctx';
import { parseOr } from '../../parse/expr';
import { emitMagnetWire } from '../magnet/source';

export function emitPartStmt(
  s: Extract<Stmt, { k: 'part' }>,
  cScope: CompileScope,
  ctx: EmitCtx
): void {
  if (s.kind === 'wire' && ctx.domain?.space === 'magnet') return emitMagnetWire(s, cScope, ctx);
  if (ctx.domain?.space !== 'circuit')
    throw new CompileError(`${s.kind} only works inside a scene circuit`, s.ln);
  known(s.kind, s.props, s.ln);
  ctx.fits(s.kind, s.props, s.ln);
  if (ctx.repeatVars.length)
    throw new CompileError(
      `a ${s.kind} can't go inside repeat; use for, which builds the parts once`,
      s.ln
    );
  const label = propStr(s.props, 'label', cScope);
  const text = label ? ctx.liveText(label, cScope, s.ln) : undefined;
  ctx.inPart = true;
  try {
    emitPart(s, cScope, text, ctx);
  } finally {
    ctx.inPart = false;
  }
}

function emitPart(
  s: Extract<Stmt, { k: 'part' }>,
  cScope: CompileScope,
  text: unknown,
  ctx: EmitCtx
) {
  const pts = s.pts.map((p) => {
    if (p.k !== 'tuple' || p.items.length !== 2)
      throw new CompileError(`${s.kind} points are (x, y) pairs`, s.ln);
    return [cNum(p.items[0], cScope, s.ln), cNum(p.items[1], cScope, s.ln)] as [number, number];
  });
  const named = s.id ? evalId(s.id, cScope, s.ln) : null;
  const push = (obj: any) => {
    ctx.applyCommon(obj, s.props, cScope, s.ln);
    if (obj.alpha !== undefined || obj.draw !== undefined || obj.ghost !== undefined)
      throw new CompileError(
        `a ${s.kind} is either in the circuit or not; use show: instead of alpha:, draw: or ghost:`,
        s.ln
      );
    ctx.partLines.set(obj, s.ln);
    ctx.link.partIds?.set(obj.id, s.ln);
    ctx.ir.objects.push(obj);
  };
  if (s.kind === 'node') {
    if (!named) throw new CompileError('a node needs a name, like node a = (0, 4)', s.ln);
    if (pts.length !== 1) throw new CompileError('a node is one point, like (0, 4)', s.ln);
    push({
      id: named,
      type: 'part',
      kind: 'node',
      from: pts[0],
      to: pts[0],
      ...(text !== undefined && { label: text }),
    });
    return;
  }
  if (s.kind === 'switch2' && pts.length !== 3)
    throw new CompileError(
      'switch2 is a path of three points with the pivot in the middle, like (2, 1) -> (0, 0) -> (2, -1)',
      s.ln
    );
  if (pts.length < 2)
    throw new CompileError(`${s.kind} needs two ends, like (0, 0) -> (0, 4)`, s.ln);
  if (s.kind !== 'wire' && s.kind !== 'switch2' && pts.length > 2)
    throw new CompileError(`only a wire can bend; ${s.kind} goes between two points`, s.ln);
  if (named && pts.length > 2 && s.kind !== 'switch2')
    throw new CompileError(
      'a bent wire has no single current, so it cannot be named; name one straight piece',
      s.ln
    );
  for (let i = 1; i < pts.length; i++) {
    if (nodeKey(pts[i - 1]) === nodeKey(pts[i]))
      throw new CompileError(`${s.kind} starts and ends at the same point`, s.ln);
  }
  if (s.kind === 'switch2' && nodeKey(pts[0]) === nodeKey(pts[2]))
    throw new CompileError('switch2 needs two different throws, the first and last points', s.ln);
  const need = (key: string) => {
    const v = ctx.propLowerR(s.props, key, cScope, s.ln);
    if (v == null) throw new CompileError(`${s.kind} needs ${key}:`, s.ln);
    return v;
  };
  const extra: any = {};
  const signs = s.props.get('signs');
  if (signs !== undefined && s.kind !== 'battery')
    throw new CompileError('signs: only a battery has + and - terminals to mark', s.ln);
  if (s.kind === 'battery') {
    extra.emf = need('emf');
    const rin = ctx.propLowerR(s.props, 'rin', cScope, s.ln);
    if (rin != null) extra.rin = rin;
    const inner = s.props.get('inner');
    if (inner !== undefined) {
      if (rin == null) throw new CompileError('inner: needs rin:, the resistance it draws', s.ln);
      extra.inner = inner === true ? { k: 'bool', v: true } : ctx.lowerR(inner, cScope, s.ln);
    }
    if (signs === true || (signs !== undefined && cBool(signs, cScope, s.ln))) extra.signs = true;
  }
  const blind = s.props.get('blind');
  if (blind === true || (blind !== undefined && cBool(blind, cScope, s.ln))) extra.blind = true;
  if (s.kind === 'resistor' || s.kind === 'lamp' || s.kind === 'rheostat') extra.ohm = need('ohm');
  if (s.kind === 'lamp') {
    const full = propNum(s.props, 'full', s.ln, cScope);
    if (full != null) {
      if (!(full > 0)) throw new CompileError('full: is a power in watts, above 0', s.ln);
      extra.full = full;
    }
  }
  if (s.kind === 'switch') {
    const closed = s.props.get('closed');
    if (closed === undefined || closed === true)
      throw new CompileError(
        'switch needs closed: a bool to flip it by tapping, or true/false',
        s.ln
      );
    if (closed.k === 'id' && ctx.ir.state[closed.name]?.type === 'boolean')
      extra.bind = closed.name;
    else extra.closed = ctx.lowerR(closed, cScope, s.ln);
  }
  if (s.kind === 'switch2') {
    const to = s.props.get('to');
    if (to === undefined || to === true)
      throw new CompileError(
        'switch2 needs to: a bool to flip it by tapping (false is the first throw, true the last), or true/false',
        s.ln
      );
    if (to.k === 'id' && ctx.ir.state[to.name]?.type === 'boolean') extra.bind = to.name;
    else extra.thrown = ctx.lowerR(to, cScope, s.ln);
    const open = s.props.get('open');
    if (open !== undefined) {
      if (open === true)
        throw new CompileError(
          'open: needs a bool or an expression, like open: pos == "off"',
          s.ln
        );
      extra.open = ctx.lowerR(open, cScope, s.ln);
    }
    push({
      id: named ?? `__part_${ctx.autoLabelId++}`,
      type: 'part',
      kind: 'switch2',
      from: pts[1],
      to: pts[0],
      to2: pts[2],
      ...extra,
      ...(text !== undefined && { label: text }),
    });
    return;
  }
  for (let i = 1; i < pts.length; i++) {
    push({
      id: named ?? `__part_${ctx.autoLabelId++}`,
      type: 'part',
      kind: s.kind,
      from: pts[i - 1],
      to: pts[i],
      ...extra,
      ...(text !== undefined && i === 1 && { label: text }),
    });
  }
}

export function parsePart(p: ParserCtx, ln: number): Stmt {
  const kind = p.eatIdent() as PartKind;
  let id: Expr | null = null;
  if (!p.check('LP')) {
    id = p.parseId();
    p.eat('ASSIGN');
  }
  const pts = [parseOr(p)];
  while (p.check('ARROW')) {
    p.pos++;
    pts.push(parseOr(p));
  }
  const props = p.parsePropsBlock();
  p.endStmt();
  return { k: 'part', kind, id, pts, props, ln };
}
