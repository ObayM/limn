import type { Stmt } from '../../ast';
import { CompileError } from '../../errors';
import { cNum, evalId, known } from '../../emit/helpers';
import type { CompileScope } from '../../emit/helpers';
import type { EmitCtx } from '../../emit/ctx';
import type { ParserCtx } from '../../parse/ctx';
import { ELEMENTS, GROUP_NAMES, SERIES, placeOf } from '@/engine/chem/elements';
import type { Block } from '@/engine/chem/elements';

const INK = 'var(--color-neutral-800)';
const EDGE = 'var(--color-neutral-400)';
const TINT: Record<Block, string> = { s: 'charge', p: 'success', d: 'primary', f: 'neutral' };
const SYMBOL_UNIT = 1.05;
const NUMBER_UNIT = 0.5;
const HEADER = 0.8;
const F_GAP = 0.4;

const round = (v: number) => Math.round(v * 1e6) / 1e6;

function span(
  s: Extract<Stmt, { k: 'ptable' }>,
  key: string,
  max: number,
  cScope: CompileScope
): [number, number] {
  const v = s.props.get(key);
  if (v === undefined) return [1, max];
  if (v === true || v.k !== 'list' || v.items.length !== 2)
    throw new CompileError(`ptable ${key}: takes [first, last], like ${key}: [4, 5]`, s.ln);
  const [a, b] = v.items.map((e) => cNum(e, cScope, s.ln));
  if (![a, b].every(Number.isInteger) || a < 1 || b > max || a > b)
    throw new CompileError(
      `ptable ${key}: needs whole numbers from 1 to ${max}, first before last`,
      s.ln
    );
  return [a, b];
}

export function emitPtable(
  s: Extract<Stmt, { k: 'ptable' }>,
  cScope: CompileScope,
  ctx: EmitCtx
): void {
  known('ptable', s.props, s.ln);
  ctx.fits('ptable', s.props, s.ln);
  const id = evalId(s.id, cScope, s.ln);
  if (ctx.groups.has(id))
    throw new CompileError(`"${id}" is already used by another object or group`, s.ln);
  if (ctx.ir.space.aspect !== 'equal')
    throw new CompileError(
      'a ptable needs aspect: equal on its scene, or its cells come out as rectangles',
      s.ln
    );

  const atV = s.props.get('at');
  let ax = 0;
  let ay = 0;
  if (atV !== undefined && atV !== true) {
    if (atV.k !== 'tuple' || atV.items.length !== 2)
      throw new CompileError('ptable at: takes (x, y)', s.ln);
    ax = cNum(atV.items[0], cScope, s.ln);
    ay = cNum(atV.items[1], cScope, s.ln);
  }
  const sizeV = s.props.get('size');
  const size = sizeV !== undefined && sizeV !== true ? cNum(sizeV, cScope, s.ln) : 1;
  if (!(size > 0)) throw new CompileError('ptable size: must be above zero', s.ln);

  const [r0, r1] = span(s, 'rows', 7, cScope);
  const [c0, c1] = span(s, 'cols', 18, cScope);
  const blocks = s.props.has('blocks');
  const numbers = s.props.has('z');
  const headers = s.props.has('groups');
  const withF = s.props.has('f');

  const common: any = {};
  ctx.applyCommon(common, s.props, cScope, s.ln);
  const ink = common.color ?? INK;

  const fRows = withF ? [6, 7].filter((p) => p >= r0 && p <= r1) : [];
  const cells = ELEMENTS.map((_, i) => placeOf(i + 1)).flatMap((pl) => {
    if (pl.block === 'f') {
      const row = fRows.indexOf(pl.period);
      const col = 3 + pl.slot;
      return row >= 0 && col >= c0 && col <= c1 ? [{ pl, col, row: -1 - row }] : [];
    }
    const g = pl.group!;
    return pl.period >= r0 && pl.period <= r1 && g >= c0 && g <= c1
      ? [{ pl, col: g, row: pl.period - r0 }]
      : [];
  });
  if (!cells.length) throw new CompileError('ptable rows and cols leave no element to draw', s.ln);

  const mainRows = r1 - r0 + 1;
  const width = (c1 - c0 + 1) * size;
  const header = headers ? HEADER * size : 0;
  const fHeight = fRows.length ? (F_GAP + fRows.length) * size : 0;
  const height = header + mainRows * size + fHeight;
  const left = ax - width / 2;
  const top = ay + height / 2;
  const cellX = (col: number) => round(left + (col - c0) * size);
  const cellY = (row: number) =>
    round(
      row >= 0
        ? top - header - (row + 1) * size
        : top - header - mainRows * size - F_GAP * size + row * size
    );

  const seriesOf = (z: number) => SERIES.findIndex((list) => list.includes(z)) + 1;
  const registered = new Set<string>();
  const addGroup = (name: string) => {
    if (registered.has(name)) return;
    registered.add(name);
    ctx.groups.set(name, s.ln);
  };

  const out: any[] = [];
  for (const { pl, col, row } of cells) {
    const own = [`${id}_${pl.symbol}`, `${id}_${pl.block}`];
    if (pl.block === 'f') own.push(`${id}_${pl.period === 6 ? 'lanthanides' : 'actinides'}`);
    else {
      own.push(`${id}_period${pl.period}`, `${id}_group${pl.group}`);
      if (pl.group! >= 8 && pl.group! <= 10) own.push(`${id}_groupVIII`);
      const series = seriesOf(pl.z);
      if (series) own.push(`${id}_series${series}`);
    }
    own.forEach(addGroup);
    const group = [id, ...own];
    const x = cellX(col);
    const y = cellY(row);
    const base = { ...common, group };
    if (blocks)
      out.push({
        ...base,
        color: TINT[pl.block],
        id: `${id}_${pl.symbol}_tint`,
        type: 'rect',
        x,
        y,
        w: size,
        h: size,
        opacity: 0.22,
        strokeWidth: 0,
      });
    out.push({
      ...base,
      color: common.color ?? EDGE,
      id: `${id}_${pl.symbol}_box`,
      type: 'rect',
      x,
      y,
      w: size,
      h: size,
      opacity: 0,
      strokeWidth: common.strokeWidth ?? 1,
    });
    out.push({
      ...base,
      color: ink,
      id: `${id}_${pl.symbol}_sym`,
      type: 'atom',
      x: round(x + size / 2),
      y: round(y + size * (numbers ? 0.42 : 0.5)),
      text: pl.symbol,
      unit: round(size * SYMBOL_UNIT),
    });
    if (numbers)
      out.push({
        ...base,
        color: ink,
        id: `${id}_${pl.symbol}_z`,
        type: 'atom',
        x: round(x + size * (0.14 + 0.04 * String(pl.z).length)),
        y: round(y + size * 0.84),
        text: String(pl.z),
        unit: round(size * NUMBER_UNIT),
      });
  }

  if (headers) {
    const y = round(top - header / 2);
    const fit = {
      w: size,
      chars: Math.max(...GROUP_NAMES.slice(c0 - 1, c1).map((n) => n.length)),
    };
    const mids: [number, number][] = [];
    for (let g = c0; g <= c1; g++) {
      const own = [`${id}_group${g}`];
      if (g >= 8 && g <= 10) own.push(`${id}_groupVIII`);
      own.forEach(addGroup);
      if (g >= 8 && g <= 10) {
        mids.push([g, round(left + (g - c0 + 0.5) * size)]);
        continue;
      }
      out.push({
        ...common,
        group: [id, ...own],
        id: `${id}_head${g}`,
        type: 'label',
        x: round(left + (g - c0 + 0.5) * size),
        y,
        text: GROUP_NAMES[g - 1],
        anchor: 'middle',
        fit,
      });
    }
    if (mids.length) {
      const own = [`${id}_groupVIII`];
      out.push({
        ...common,
        group: [id, ...own],
        id: `${id}_headVIII`,
        type: 'label',
        x: round((mids[0][1] + mids[mids.length - 1][1]) / 2),
        y,
        text: 'VIII',
        anchor: 'middle',
        fit,
      });
      if (mids.length > 1)
        out.push({
          ...common,
          group: [id, ...own],
          id: `${id}_headVIII_line`,
          type: 'line',
          x1: round(mids[0][1] - 0.4 * size),
          y1: round(top - header + 0.08 * size),
          x2: round(mids[mids.length - 1][1] + 0.4 * size),
          y2: round(top - header + 0.08 * size),
          strokeWidth: common.strokeWidth ?? 1,
          color: EDGE,
        });
    }
  }

  ctx.groups.set(id, s.ln);
  ctx.ir.objects.push(...out);
}

export function parsePtable(p: ParserCtx, ln: number): Stmt {
  p.eat('IDENT', 'ptable');
  const id = p.parseId();
  const props = p.parsePropsBlock();
  p.endStmt();
  return { k: 'ptable', id, props, ln };
}
