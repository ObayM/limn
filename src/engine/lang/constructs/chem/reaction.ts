import type { Stmt } from '../../ast';
import { CompileError } from '../../errors';
import { asIR, cNum, evalFstr, evalId, known } from '../../emit/helpers';
import type { CompileScope } from '../../emit/helpers';
import type { EmitCtx } from '../../emit/ctx';
import type { ParserCtx } from '../../parse/ctx';
import type { ExprIR } from '@/engine/expr';
import { SmilesError } from '@/engine/chem/smiles';
import { LayoutError } from '@/engine/chem/layout2d';
import { drawReaction, ReactionError, type Fade } from '@/engine/chem/reaction';

const BOND_WIDTH = 1.6;
const INK = 'var(--color-neutral-800)';

const num = (v: number): ExprIR => ({ k: 'num', v });
const bin = (op: '+' | '-' | '*', l: ExprIR, r: ExprIR): ExprIR => ({ k: 'bin', op, l, r });

export function emitReaction(
  s: Extract<Stmt, { k: 'reaction' }>,
  cScope: CompileScope,
  ctx: EmitCtx
): void {
  known('reaction', s.props, s.ln);
  ctx.fits('reaction', s.props, s.ln);
  const id = evalId(s.id, cScope, s.ln);
  if (ctx.groups.has(id))
    throw new CompileError(`"${id}" is already used by another object or group`, s.ln);
  if (ctx.ir.space.aspect !== 'equal')
    throw new CompileError(
      'a reaction needs aspect: equal on its scene, or its bond angles come out skewed',
      s.ln
    );
  if (s.smiles.k !== 'str')
    throw new CompileError('reaction takes its SMILES as a quoted string', s.ln);
  const smiles = s.smiles.fstr ? evalFstr(s.smiles.v, cScope) : s.smiles.v;

  const byV = s.props.get('by');
  if (!byV || byV === true) throw new CompileError('reaction needs by: <param from 0 to 1>', s.ln);
  const lowered = asIR(ctx.lowerR(byV, cScope, s.ln)) as ExprIR;
  const by: ExprIR =
    lowered.k === 'num'
      ? num(Math.min(1, Math.max(0, lowered.v)))
      : { k: 'call', fn: 'clamp', args: [lowered, num(0), num(1)] };

  const atV = s.props.get('at');
  let ax = 0;
  let ay = 0;
  if (atV !== undefined && atV !== true) {
    if (atV.k !== 'tuple' || atV.items.length !== 2)
      throw new CompileError('reaction at: takes (x, y)', s.ln);
    ax = cNum(atV.items[0], cScope, s.ln);
    ay = cNum(atV.items[1], cScope, s.ln);
  }
  const sizeV = s.props.get('size');
  const size = sizeV !== undefined && sizeV !== true ? cNum(sizeV, cScope, s.ln) : 1;
  if (!(size > 0)) throw new CompileError('reaction size: must be above zero', s.ln);

  let drawing;
  try {
    drawing = drawReaction(smiles);
  } catch (e) {
    if (e instanceof ReactionError)
      throw new CompileError(
        `reaction "${smiles}": ${e.message}${e.column ? ` (column ${e.column + 1})` : ''}`,
        s.ln,
        s.smilesCol - 1 + e.column
      );
    if (e instanceof SmilesError)
      throw new CompileError(
        `reaction "${smiles}": ${e.message} (column ${e.column + 1})`,
        s.ln,
        s.smilesCol - 1 + e.column
      );
    if (e instanceof LayoutError)
      throw new CompileError(`reaction "${smiles}": ${e.message}`, s.ln, s.smilesCol - 1);
    throw e;
  }

  const common: any = {};
  ctx.applyCommon(common, s.props, cScope, s.ln);
  common.color ??= INK;

  const place = (v: number, origin: number) => Math.round((origin + v * size) * 1e6) / 1e6;
  const along = (a: number, b: number): number | ExprIR => {
    if (a === b) return a;
    if (by.k === 'num') return Math.round((a + (b - a) * by.v) * 1e6) / 1e6;
    return bin('+', num(a), bin('*', num(Math.round((b - a) * 1e6) / 1e6), by));
  };
  const fade = (f: Fade): ExprIR | number | undefined => {
    if (f === 'stay') return undefined;
    if (by.k === 'num') return Math.max(0, f === 'out' ? 1 - 2 * by.v : 2 * by.v - 1);
    return f === 'out'
      ? bin('-', num(1), bin('*', num(2), by))
      : bin('-', bin('*', num(2), by), num(1));
  };
  const mix = (a: number, b: number, origin: number) => along(place(a, origin), place(b, origin));
  const withFade = (o: any, f: Fade) => {
    const a = fade(f);
    if (a !== undefined) o.alpha = a;
    return o;
  };

  const groupsOf = (...own: string[]) => [id, ...own];
  const broken: string[] = [];
  const formed: string[] = [];
  const registered = new Set<string>();
  const addGroup = (name: string) => {
    if (registered.has(name)) return;
    registered.add(name);
    ctx.groups.set(name, s.ln);
  };

  const out: any[] = [];
  for (const l of drawing.lines) {
    const bondGroup = `${id}_${l.bond}`;
    const own = [bondGroup, ...l.maps.map((m) => `${id}_m${m}`)];
    if (l.broken) own.push(`${id}_broken`);
    if (l.formed) own.push(`${id}_formed`);
    own.forEach(addGroup);
    const oid = `${id}_${l.id}`;
    if (l.broken) broken.push(oid);
    if (l.formed) formed.push(oid);
    out.push(
      withFade(
        {
          ...common,
          group: groupsOf(...own),
          id: oid,
          type: 'line',
          x1: mix(l.from[0], l.to[0], ax),
          y1: mix(l.from[1], l.to[1], ay),
          x2: mix(l.from[2], l.to[2], ax),
          y2: mix(l.from[3], l.to[3], ay),
          strokeWidth: common.strokeWidth ?? BOND_WIDTH,
        },
        l.fade
      )
    );
  }
  for (const r of drawing.rings)
    out.push(
      withFade(
        {
          ...common,
          group: groupsOf(),
          id: `${id}_${r.id}`,
          type: 'circle',
          x: mix(r.from.x, r.to.x, ax),
          y: mix(r.from.y, r.to.y, ay),
          r: along(Math.round(r.from.r * size * 1e6) / 1e6, Math.round(r.to.r * size * 1e6) / 1e6),
          opacity: 0,
          strokeWidth: common.strokeWidth ?? BOND_WIDTH,
        },
        r.fade
      )
    );
  for (const a of drawing.atoms) {
    const own = a.maps.map((m) => `${id}_m${m}`);
    own.forEach(addGroup);
    out.push(
      withFade(
        {
          ...common,
          group: groupsOf(...own),
          id: `${id}_${a.id}`,
          type: 'atom',
          x: mix(a.from.x, a.to.x, ax),
          y: mix(a.from.y, a.to.y, ay),
          text: a.text,
          unit: size,
        },
        a.fade
      )
    );
  }

  ctx.groups.set(id, s.ln);
  ctx.ir.objects.push(...out);
}

export function parseReaction(p: ParserCtx, ln: number): Stmt {
  p.eat('IDENT', 'reaction');
  const id = p.parseId();
  p.eat('ASSIGN');
  const smilesCol = p.tokens[p.pos].col;
  const smiles = p.parseExpr();
  const props = p.parsePropsBlock();
  p.endStmt();
  return { k: 'reaction', id, smiles, smilesCol, props, ln };
}
