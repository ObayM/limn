import type { Expr, Stmt } from '../../ast';
import { CompileError } from '../../errors';
import { cNum, evalFstr, evalId, known, suggest } from '../../emit/helpers';
import type { CompileScope } from '../../emit/helpers';
import type { EmitCtx } from '../../emit/ctx';
import type { ParserCtx } from '../../parse/ctx';
import type { NumExpr } from '@/engine/expr';
import {
  DEFAULT_LEVEL,
  DEFAULT_SIZE,
  TUBE_COLOURS,
  TUBE_PARTS,
  isTubeColour,
  tubeBoxes,
  tubeGeometry,
} from '@/engine/chem/tube';
import type { TubePiece } from '@/engine/chem/tube';

const LABEL_SIZE = 14;
const LABEL_GAP = 0.1;
const UNDER_GAP = 0.2;
const INK = 'var(--color-neutral-800)';

const round = (v: number) => Math.round(v * 1e6) / 1e6;

const constant = (n: NumExpr): number | null => {
  if (typeof n === 'number') return n;
  return n.k === 'num' ? n.v : null;
};

export function emitTube(
  s: Extract<Stmt, { k: 'tube' }>,
  cScope: CompileScope,
  ctx: EmitCtx
): void {
  known('tube', s.props, s.ln);
  ctx.fits('tube', s.props, s.ln);
  const id = evalId(s.id, cScope, s.ln);
  if (ctx.groups.has(id))
    throw new CompileError(`"${id}" is already used by another object or group`, s.ln);
  if (ctx.ir.space.aspect !== 'equal')
    throw new CompileError(
      'a tube needs aspect: equal on its scene, or its glass comes out stretched',
      s.ln
    );
  if (ctx.ir.space.axes !== false)
    throw new CompileError(
      'a tube needs axes: false on its scene, so no axes are drawn through it',
      s.ln
    );
  if (ctx.repeatVars.length)
    throw new CompileError(
      "a tube can't go inside repeat; use for, which builds the tubes once",
      s.ln
    );

  if (s.pos.k !== 'tuple' || s.pos.items.length !== 2)
    throw new CompileError('tube takes its position as (x, y), like tube t = (0, 0)', s.ln);
  const x = cNum(s.pos.items[0], cScope, s.ln);
  const y = cNum(s.pos.items[1], cScope, s.ln);
  const sizeV = s.props.get('size');
  const size = sizeV !== undefined && sizeV !== true ? cNum(sizeV, cScope, s.ln) : DEFAULT_SIZE;
  if (!(size > 0)) throw new CompileError('tube size: must be above zero', s.ln);

  const has = (key: string) => s.props.has(key);
  const colour = (key: string): string | undefined => {
    const v = s.props.get(key);
    if (v === undefined || v === true) return undefined;
    const name = v.k === 'id' ? v.name : v.k === 'str' ? v.v : '';
    if (!isTubeColour(name))
      throw new CompileError(
        `tube ${key}: "${name}" is not a colour a tube can show${suggest(name, TUBE_COLOURS)}. The colours are ${TUBE_COLOURS.join(', ')}`,
        s.ln
      );
    return name;
  };
  const live = (key: string): NumExpr | undefined => {
    const v = s.props.get(key);
    if (v === undefined) return undefined;
    if (v === true) return 1;
    return ctx.lowerR(v, cScope, s.ln);
  };
  const needs = (key: string, other: string, why = `${other}:`) => {
    if (has(key) && !has(other))
      throw new CompileError(`tube ${key}: only means something with ${why}`, s.ln);
  };

  const liquid = colour('liquid');
  const turn = colour('turn');
  const solid = colour('solid');
  const vapour = colour('vapour');
  const ring = colour('ring');
  const strip = colour('strip');
  const stripTurn = colour('stripTurn');

  needs('level', 'liquid');
  needs('turn', 'liquid');
  needs('mix', 'turn');
  needs('bubbles', 'liquid');
  needs('amount', 'solid');
  needs('settled', 'solid');
  needs('fumes', 'vapour');
  needs('ringed', 'ring');
  needs('ring', 'liquid', 'a liquid to float in, so liquid:');
  needs('stripTurn', 'strip');
  needs('stripMix', 'stripTurn');
  if (has('turn') && !has('mix'))
    throw new CompileError(
      'tube turn: needs mix:, 0 for the liquid colour and 1 for the turn colour',
      s.ln
    );
  if (has('stripTurn') && !has('stripMix'))
    throw new CompileError(
      'tube stripTurn: needs stripMix:, 0 for the strip colour and 1 for stripTurn',
      s.ln
    );

  const toV = s.props.get('to');
  let to: string | undefined;
  if (toV !== undefined && toV !== true) {
    to = toV.k === 'id' ? toV.name : toV.k === 'str' ? toV.v : undefined;
    if (to === undefined) throw new CompileError('tube to: names another tube', s.ln);
    if (to === id) throw new CompileError('a tube cannot deliver into itself', s.ln);
    if (has('strip') || has('dropper'))
      throw new CompileError(
        'a tube with a stopper (to:) has no open mouth for a strip or a dropper',
        s.ln
      );
  }

  const common: any = {};
  ctx.applyCommon(common, s.props, cScope, s.ln);

  const levelExpr = liquid ? (live('level') ?? DEFAULT_LEVEL) : undefined;
  const levelK = levelExpr === undefined ? null : constant(levelExpr);
  const g = tubeGeometry(size);

  const parts = {
    liquid: liquid !== undefined,
    solid: solid !== undefined,
    vapour: vapour !== undefined,
    ring: ring !== undefined,
    strip: strip !== undefined,
  };
  const registered = new Set<string>();
  const addGroup = (name: string) => {
    if (registered.has(name)) return;
    registered.add(name);
    ctx.groups.set(name, s.ln);
  };
  const partGroup = (part: string) => `${id}_${part}`;
  for (const part of TUBE_PARTS) if (parts[part]) addGroup(partGroup(part));

  const piece = (name: TubePiece, extra: Record<string, unknown>, part?: string) => ({
    ...common,
    type: 'tube',
    id: `${id}_${name}_obj`,
    group: part ? [id, partGroup(part)] : [id],
    tube: id,
    piece: name,
    x,
    y,
    size,
    ...extra,
  });
  const defined = (o: Record<string, unknown>) =>
    Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined));

  const out: any[] = [];
  if (has('heat')) out.push(piece('flame', { heat: live('heat') }));
  if (liquid)
    out.push(
      piece(
        'liquid',
        defined({
          liquid,
          level: levelExpr,
          turn,
          mix: live('mix'),
          bubbles: live('bubbles'),
        }),
        'liquid'
      )
    );
  if (solid)
    out.push(
      piece(
        'solid',
        defined({
          solid,
          level: levelExpr,
          amount: live('amount') ?? 1,
          settled: live('settled') ?? 0,
        }),
        'solid'
      )
    );
  if (ring)
    out.push(
      piece('ring', defined({ ring, level: levelExpr, ringed: live('ringed') ?? 1 }), 'ring')
    );
  if (vapour)
    out.push(
      piece('vapour', defined({ vapour, level: levelExpr, fumes: live('fumes') ?? 1 }), 'vapour')
    );
  out.push(piece('glass', {}));
  if (strip)
    out.push(
      piece(
        'strip',
        defined({ strip, stripTurn, level: levelExpr, stripMix: live('stripMix') ?? 0 }),
        'strip'
      )
    );
  if (to) {
    const link = piece('delivery', {});
    out.push(link);
    ctx.tubeLinks.push({ obj: link, to, ln: s.ln });
  }
  if (has('dropper'))
    out.push(piece('dropper', defined({ falls: live('dropper'), level: levelExpr })));

  const boxes = tubeBoxes(size, parts, levelK);
  const hit = (
    name: string,
    box: NonNullable<ReturnType<typeof tubeBoxes>['tube']>,
    groups: string[]
  ) =>
    out.push({
      ...common,
      type: 'rect',
      id: name,
      group: groups,
      x: round(x + box.x0),
      y: round(y + box.y0),
      w: round(box.x1 - box.x0),
      h: round(box.y1 - box.y0),
      opacity: 0,
      strokeWidth: 0,
    });
  hit(`${id}_hit`, boxes.tube!, [id]);
  for (const part of TUBE_PARTS) {
    const box = boxes[part];
    if (box) hit(`${id}_${part}_hit`, box, [id, partGroup(part)]);
  }

  const text = (key: 'label' | 'under') => {
    const v = s.props.get(key);
    if (v === undefined || v === true || v.k !== 'str') return undefined;
    const raw = v.fstr ? evalFstr(v.v, cScope) : v.v;
    if (!raw.includes('$')) return { text: raw, tex: false };
    const whole = /^\s*\$([^$]+)\$\s*$/.exec(raw);
    if (!whole)
      throw new CompileError(
        `tube ${key}: takes plain text or one $...$ formula, not a mix of the two`,
        s.ln
      );
    return { text: whole[1], tex: true };
  };
  const word = (key: 'label' | 'under', at: number) => {
    const t = text(key);
    if (!t) return;
    const shown: Expr = { k: 'str', v: t.text, fstr: false };
    out.push({
      ...common,
      type: 'label',
      id: `${id}_${key}`,
      group: [id],
      x: round(x),
      y: round(at),
      text: ctx.shownText(shown, cScope, s.ln),
      anchor: 'middle',
      color: INK,
      fontSize: LABEL_SIZE,
      ...(t.tex && { tex: true }),
    });
  };
  const above = to ? g.rise : has('dropper') ? g.dropperTop : has('strip') ? g.strip.top : g.mouth;
  word('label', y + above + LABEL_GAP * size);
  word('under', y - (UNDER_GAP * size + (has('heat') ? g.flameDepth : 0)));

  ctx.groups.set(id, s.ln);
  ctx.ir.objects.push(...out);
}

export function resolveTubes(
  objects: { id?: string; type?: string; piece?: string; tube?: string; [k: string]: any }[],
  links: { obj: any; to: string; ln: number }[]
): void {
  if (!links.length) return;
  const glass = objects.filter((o) => o.type === 'tube' && o.piece === 'glass');
  for (const link of links) {
    const target = glass.find((o) => o.tube === link.to);
    if (!target)
      throw new CompileError(
        `tube to: no tube "${link.to}" in this scene${suggest(
          link.to,
          glass.map((o) => o.tube as string)
        )}`,
        link.ln
      );
    link.obj.to = { x: target.x, y: target.y, size: target.size };
  }
}

export function parseTube(p: ParserCtx, ln: number): Stmt {
  p.eat('IDENT', 'tube');
  const id = p.parseId();
  p.eat('ASSIGN');
  const pos = p.parseExpr();
  const props = p.parsePropsBlock();
  p.endStmt();
  return { k: 'tube', id, pos, props, ln };
}
