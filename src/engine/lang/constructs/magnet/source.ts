import type { Expr, Stmt } from '../../ast';
import { CompileError } from '../../errors';
import { evalId, known, propStr, suggest } from '../../emit/helpers';
import type { CompileScope } from '../../emit/helpers';
import type { EmitCtx } from '../../emit/ctx';
import type { ParserCtx } from '../../parse/ctx';
import { parseOr } from '../../parse/expr';
import { FLOWS } from '@/engine/ir/schema';

type Source = Extract<Stmt, { k: 'source' }>;
type Part = Extract<Stmt, { k: 'part' }>;

export function parseSource(p: ParserCtx, ln: number): Stmt {
  const kind = p.eatIdent() as Source['kind'];
  const id = p.parseId();
  const pts: Expr[] = [];
  if (p.check('ASSIGN')) {
    p.pos++;
    pts.push(parseOr(p));
    while (p.check('ARROW')) {
      p.pos++;
      pts.push(parseOr(p));
    }
  }
  const props = p.parsePropsBlock();
  p.endStmt();
  return { k: 'source', kind, id, pts, props, ln };
}

function placed(what: string, ctx: EmitCtx, ln: number) {
  if (ctx.domain?.space !== 'magnet')
    throw new CompileError(`${what} only works inside a scene magnet`, ln);
  if (ctx.repeatVars.length)
    throw new CompileError(`a ${what} can't go inside repeat; use for, which builds them once`, ln);
}

function points(
  s: { pts: Expr[]; ln: number },
  kind: string,
  want: number,
  ctx: EmitCtx,
  cScope: CompileScope
) {
  if (s.pts.length !== want || s.pts.some((e) => e.k !== 'tuple' || e.items.length !== 2))
    throw new CompileError(
      want === 1
        ? `${kind} is one point, like (0, 0)`
        : `${kind} goes between two points, like (0, 0) -> (4, 0)`,
      s.ln
    );
  return s.pts.map((e) => ctx.lowerPairR(e, cScope, s.ln));
}

type Flow = (typeof FLOWS)[number] | { bind: string };

function flowOf(
  v: Expr | true | undefined,
  what: string,
  ctx: EmitCtx,
  ln: number
): Flow | undefined {
  if (v === undefined || v === true || v.k !== 'id') return undefined;
  const word = FLOWS.find((f) => f === v.name);
  if (word) return word;
  const state = ctx.ir.state[v.name];
  if (state?.type !== 'enum') return undefined;
  const odd = state.options.find((o: string) => !FLOWS.some((f) => f === o));
  if (odd !== undefined)
    throw new CompileError(
      `${what}: choice "${v.name}" offers "${odd}", but only ${FLOWS.join(' and ')} mean a direction through the page`,
      ln
    );
  return { bind: v.name };
}

const same = (a: unknown, b: unknown) => typeof a === 'number' && a === b;

function finish(
  obj: Record<string, unknown>,
  s: Pick<Source, 'props' | 'ln'>,
  cScope: CompileScope,
  ctx: EmitCtx
) {
  ctx.applyCommon(obj, s.props, cScope, s.ln);
  ctx.ir.objects.push(obj);
}

export function emitSource(s: Source, cScope: CompileScope, ctx: EmitCtx): void {
  placed(s.kind, ctx, s.ln);
  known(s.kind, s.props, s.ln);
  ctx.fits(s.kind, s.props, s.ln);
  const id = evalId(s.id, cScope, s.ln);
  const need = (key: string) => {
    const v = ctx.propLowerR(s.props, key, cScope, s.ln);
    if (v == null) throw new CompileError(`${s.kind} needs ${key}:`, s.ln);
    return v;
  };
  const label = propStr(s.props, 'label', cScope);
  const text = label ? ctx.liveText(label, cScope, s.ln) : undefined;
  ctx.inPart = true;
  try {
    if (s.kind === 'field') {
      if (s.pts.length)
        throw new CompileError('a field has no position; give it a region: instead', s.ln);
      const B = need('B');
      const dirV = s.props.get('dir');
      if (dirV === undefined || dirV === true)
        throw new CompileError('field needs dir: in, out, or an angle in degrees', s.ln);
      const flow = flowOf(dirV, 'dir', ctx, s.ln);
      const dir = flow ?? { angle: ctx.lowerR(dirV, cScope, s.ln) };
      const obj: Record<string, unknown> = { id, type: 'field', B, dir };
      const regionV = s.props.get('region');
      if (regionV !== undefined) {
        if (regionV === true || regionV.k !== 'arrow')
          throw new CompileError('region: is a rectangle, like (0, 0) -> (4, 3)', s.ln);
        const [a, b] = [
          ctx.lowerPairR(regionV.from, cScope, s.ln),
          ctx.lowerPairR(regionV.to, cScope, s.ln),
        ];
        if (same(a[0], b[0]) || same(a[1], b[1]))
          throw new CompileError(
            'region: has no area; its two corners need different x and y',
            s.ln
          );
        obj.region = [a[0], a[1], b[0], b[1]];
      }
      finish(obj, s, cScope, ctx);
      return;
    }
    if (s.kind === 'magnet') {
      const [a, b] = points(s, 'magnet', 2, ctx, cScope);
      if (same(a[0], b[0]) && same(a[1], b[1]))
        throw new CompileError('magnet starts and ends at the same point', s.ln);
      const obj: Record<string, unknown> = {
        id,
        type: 'magnet',
        x1: a[0],
        y1: a[1],
        x2: b[0],
        y2: b[1],
      };
      const strength = ctx.propLowerR(s.props, 'strength', cScope, s.ln);
      if (strength != null) obj.strength = strength;
      finish(obj, s, cScope, ctx);
      return;
    }
    const [[x, y]] = points(s, 'probe', 1, ctx, cScope);
    const obj: Record<string, unknown> = { id, type: 'probe', x, y };
    if (s.props.get('compass') === true) obj.compass = true;
    if (s.props.get('arrow') === true) obj.arrow = true;
    if (text !== undefined) obj.label = text;
    finish(obj, s, cScope, ctx);
  } finally {
    ctx.inPart = false;
  }
}

export function emitMagnetWire(s: Part, cScope: CompileScope, ctx: EmitCtx): void {
  known('wire', s.props, s.ln);
  ctx.fits('wire', s.props, s.ln);
  if (ctx.repeatVars.length)
    throw new CompileError(
      "a wire can't go inside repeat; use for, which builds the wires once",
      s.ln
    );
  for (const key of ['signs', 'alpha', 'draw', 'ghost'])
    if (s.props.has(key))
      throw new CompileError(
        key === 'signs'
          ? 'signs: only a battery has + and - terminals to mark'
          : `a wire is either in the scene or not; use show: instead of ${key}:`,
        s.ln
      );
  if (!s.id)
    throw new CompileError('a wire in a magnet scene needs a name, like wire W = (0, 0)', s.ln);
  if (s.pts.length < 1 || s.pts.length > 2)
    throw new CompileError(
      'a wire here is one point (through the page) or two (lying in the page)',
      s.ln
    );
  const id = evalId(s.id, cScope, s.ln);
  const label = propStr(s.props, 'label', cScope);
  const text = label ? ctx.liveText(label, cScope, s.ln) : undefined;
  ctx.inPart = true;
  try {
    const pts = points(s, 'wire', s.pts.length, ctx, cScope);
    const I = ctx.propLowerR(s.props, 'I', cScope, s.ln);
    if (I == null) throw new CompileError('wire needs I: the current in amps', s.ln);
    const obj: Record<string, unknown> = { id, type: 'wire', x1: pts[0][0], y1: pts[0][1], I };
    const flowV = s.props.get('flow');
    if (pts.length === 2) {
      if (same(pts[0][0], pts[1][0]) && same(pts[0][1], pts[1][1]))
        throw new CompileError('wire starts and ends at the same point', s.ln);
      if (flowV !== undefined)
        throw new CompileError(
          'flow: is for a wire through the page; a wire lying in the page runs from its first end to its second',
          s.ln
        );
      obj.x2 = pts[1][0];
      obj.y2 = pts[1][1];
    } else {
      const flow = flowOf(flowV, 'flow', ctx, s.ln);
      if (!flow) {
        const word =
          flowV !== undefined && flowV !== true && flowV.k === 'id' ? flowV.name : undefined;
        throw new CompileError(
          word
            ? `flow: "${word}" is not in, out or a choice declared here${suggest(word, [...FLOWS, ...Object.keys(ctx.ir.state)])}`
            : 'a wire through the page needs flow: in or out',
          s.ln
        );
      }
      obj.flow = flow;
    }
    if (text !== undefined) obj.label = text;
    ctx.applyCommon(obj, s.props, cScope, s.ln);
    ctx.ir.objects.push(obj);
  } finally {
    ctx.inPart = false;
  }
}
