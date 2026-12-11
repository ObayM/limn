import type { Expr, Stmt } from '../../ast';
import { CompileError } from '../../errors';
import { cNum, evalFstr, known, niceNum, suggest } from '../../emit/helpers';
import type { CompileScope } from '../../emit/helpers';
import type { EmitCtx } from '../../emit/ctx';
import type { ParserCtx } from '../../parse/ctx';
import type { ExprIR } from '@/engine/expr';
import { SPEC } from '../../spec';
import { EDGE, GLYPH, INK, MUTED, REF_WIDTH, round } from './text';

type SceneStmt = Extract<Stmt, { k: 'scene' }>;
type SpanStmt = Extract<Stmt, { k: 'tspan' }>;
type EventStmt = Extract<Stmt, { k: 'event' }>;
type MarkerStmt = Extract<Stmt, { k: 'marker' }>;

export const TIMELINE_PROPS = ['xlabel', 'ticks'];

const SPAN_FONT = 13;
const EVENT_FONT = 12;
const TICK_FONT = 11;
const BAR = 26;
const ABOVE = 18;
const LANE_GAP = 8;
const EVENT_ROW = 18;
const MAX_EVENT_ROWS = 3;
const SIDE = 24;
const MARGIN = 10;
const DIM = 0.35;
const HANDLE = 20;
const VALUE = 42;
const DRAWS = new Set(['object', 'object3', 'annotation', 'circuit', 'magnet']);

const width = (text: string, font: number) => text.length * font * GLYPH;

function parseNamed(p: ParserCtx, ln: number, word: 'span' | 'event' | 'marker'): Stmt {
  p.eat('IDENT', word);
  const t = p.peek();
  if (t.type !== 'IDENT')
    throw new CompileError(
      `a ${word} needs an id first, like ${word === 'span' ? 'span stage = [0, 3]' : `${word} day = 3`}`,
      t.line,
      t.col
    );
  const id = p.eatIdent();
  if (!p.check('ASSIGN')) {
    const at = p.peek();
    throw new CompileError(
      word === 'span'
        ? `span ${id} needs = and where it runs, like span ${id} = [0, 3]`
        : `${word} ${id} needs = and where it sits on the axis, like ${word} ${id} = 3`,
      at.line,
      at.col
    );
  }
  p.pos++;
  const value = p.parseExpr();
  const props = p.parsePropsBlock();
  p.endStmt();
  if (word === 'span') {
    if (value.k !== 'list' || value.items.length !== 2)
      throw new CompileError(`span ${id} = [from, to], two numbers on the axis`, ln);
    return { k: 'tspan', id, from: value.items[0], to: value.items[1], props, ln };
  }
  return { k: word, id, at: value, props, ln };
}

export function parseTimelineStmt(p: ParserCtx): Stmt | null {
  const t = p.peek();
  if (t.type !== 'IDENT') return p.parseStmt();
  if (t.raw === 'span' || t.raw === 'event' || t.raw === 'marker')
    return parseNamed(p, t.line, t.raw);
  const spec = SPEC.find((s) => s.keyword === t.raw);
  if (spec && DRAWS.has(spec.family))
    throw new CompileError(
      `a timeline draws only spans, events and a marker, so it has no ${t.raw}. Put the words on a span or an event with label:`,
      t.line,
      t.col
    );
  return p.parseStmt();
}

function position(e: Expr, cScope: CompileScope, ln: number): number {
  if (e.k === 'str')
    throw new CompileError(
      'timeline positions are numbers on its axis. Count days, weeks or years from a start and say which in xlabel:.',
      ln
    );
  return cNum(e, cScope, ln);
}

function labelOf(props: Map<string, Expr | true>, what: string, ln: number): string | undefined {
  const v = props.get('label');
  if (v === undefined) return undefined;
  if (v === true || v.k !== 'str') throw new CompileError(`${what} label: takes a string`, ln);
  return v.fstr ? evalFstr(v.v, {}) : v.v;
}

function niceStep(range: number): number {
  const rough = range / 6;
  const mag = 10 ** Math.floor(Math.log10(rough));
  return [1, 2, 5, 10].map((m) => m * mag).find((s) => range / s <= 8)!;
}

export function emitTimeline(s: SceneStmt, cScope: CompileScope, ctx: EmitCtx): void {
  const spans = s.children.filter((c): c is SpanStmt => c.k === 'tspan');
  const events = s.children.filter((c): c is EventStmt => c.k === 'event');
  const markers = s.children.filter((c): c is MarkerStmt => c.k === 'marker');
  const rest = s.children.filter((c) => !['tspan', 'event', 'marker'].includes(c.k));

  const xV = s.props.get('x');
  if (!xV || xV === true || xV.k !== 'list' || xV.items.length !== 2)
    throw new CompileError(
      'a timeline needs x: [start, end], the first and last day, week or year it shows',
      s.ln
    );
  const [start, end] = xV.items.map((e) => position(e, cScope, s.ln));
  if (!(start < end)) throw new CompileError('x: [start, end] needs start below end', s.ln);

  if (markers.length > 1)
    throw new CompileError('a timeline has one marker; drop the others', markers[1].ln);
  const marker = markers[0];
  if (marker) {
    const twin = rest.find(
      (c) => (c.k === 'param' || c.k === 'bool_d' || c.k === 'choice_d') && c.name === marker.id
    );
    if (twin)
      throw new CompileError(
        `marker ${marker.id} declares ${marker.id} itself, so drop the param line.`,
        twin.ln
      );
    known('marker', marker.props, marker.ln);
    const at = position(marker.at, cScope, marker.ln);
    if (at < start || at > end)
      throw new CompileError(
        `marker ${marker.id} starts at ${niceNum(at)}, off the timeline from ${niceNum(start)} to ${niceNum(end)}`,
        marker.ln
      );
    const stepV = marker.props.get('step');
    const step =
      stepV !== undefined && stepV !== true
        ? cNum(stepV, cScope, marker.ln)
        : end - start >= 5
          ? 1
          : end - start >= 1
            ? 0.1
            : 0.01;
    if (!(step > 0)) throw new CompileError('marker step: has to be above 0', marker.ln);
    ctx.declare(marker.id, { type: 'number', init: at, min: start, max: end, step }, marker.ln);
  }
  if (ctx.link.stateOnly) {
    ctx.run(rest, cScope);
    return;
  }

  for (const key of s.props.keys()) {
    if (key === 'y' || key === 'y.axis')
      throw new CompileError('a timeline sets its own height, so it takes no y:', s.ln);
    if (key === 'x.axis')
      throw new CompileError('name the axis with xlabel: "days after birth", not x: { }', s.ln);
    if (!['x', 'alt', ...TIMELINE_PROPS].includes(key))
      throw new CompileError(
        `a timeline takes x:, xlabel:, ticks: and alt:, not ${key}${suggest(key, TIMELINE_PROPS)}`,
        s.ln
      );
  }
  if (!spans.length && !events.length)
    throw new CompileError(
      'a timeline needs spans or events: span stage = [0, 3] { label: "..." }, event birth = 0 { label: "..." }',
      s.ln
    );

  const xlabelV = s.props.get('xlabel');
  if (xlabelV !== undefined && (xlabelV === true || xlabelV.k !== 'str'))
    throw new CompileError('xlabel: takes a string, like xlabel: "days after birth"', s.ln);
  const xlabel = xlabelV?.v;
  const ticksV = s.props.get('ticks');
  const tick =
    ticksV !== undefined && ticksV !== true ? cNum(ticksV, cScope, s.ln) : niceStep(end - start);
  if (!(tick > 0)) throw new CompileError('ticks: has to be above 0', s.ln);
  if ((end - start) / tick > 40)
    throw new CompileError(
      `ticks: ${niceNum(tick)} puts more than 40 ticks on the axis; use a bigger step`,
      s.ln
    );

  const scale = (REF_WIDTH - 2 * SIDE) / (end - start);
  const px = (v: number) => (v - start) * scale;
  const unit = 1 / scale;
  const seen = new Set<string>();
  const own = (id: string, ln: number) => {
    if (seen.has(id)) throw new CompileError(`"${id}" names two things in this timeline`, ln);
    if (marker && id === marker.id)
      throw new CompileError(`"${id}" is the marker's name; give this its own id`, ln);
    seen.add(id);
  };

  const bars = spans.map((sp) => {
    known('span', sp.props, sp.ln);
    own(sp.id, sp.ln);
    const a = position(sp.from, cScope, sp.ln);
    const b = position(sp.to, cScope, sp.ln);
    if (b < a)
      throw new CompileError(
        `span ${sp.id} runs backwards, write [${niceNum(b)}, ${niceNum(a)}].`,
        sp.ln
      );
    if (b === a)
      throw new CompileError(
        `span ${sp.id} starts and ends at ${niceNum(a)}; a moment is an event`,
        sp.ln
      );
    if (a < start)
      throw new CompileError(
        `span ${sp.id} starts at ${niceNum(a)}, before the start of the timeline at ${niceNum(start)}. Widen x: or shorten it.`,
        sp.ln
      );
    if (b > end)
      throw new CompileError(
        `span ${sp.id} ends at ${niceNum(b)}, past the end of the timeline at ${niceNum(end)}. Widen x: or shorten it.`,
        sp.ln
      );
    const label = labelOf(sp.props, `span ${sp.id}`, sp.ln);
    const inside = !label || width(label, SPAN_FONT) + 12 <= px(b) - px(a);
    const wide = label ? width(label, SPAN_FONT) : 0;
    const flush = !inside && px(a) + wide > px(end) + SIDE - 4;
    const from = flush ? Math.min(px(a), px(b) - wide) : px(a);
    const reach = inside || flush ? px(b) : Math.max(px(b), px(a) + wide + 8);
    return { sp, a, b, label, inside, flush, from, reach, lane: 0 };
  });
  const laneEnds: number[] = [];
  for (const bar of [...bars].sort((p, q) => p.a - q.a)) {
    let lane = laneEnds.findIndex((e) => e <= bar.from + 0.5);
    if (lane < 0) lane = laneEnds.length;
    laneEnds[lane] = bar.reach + (bar.inside ? 0 : 6);
    bar.lane = lane;
  }
  const lanes = laneEnds.length;
  const laneTop: number[] = [];
  let y = 0;
  for (let l = 0; l < lanes; l++) {
    const above = bars.some((b) => b.lane === l && !b.inside);
    laneTop.push(y + (above ? ABOVE : 0));
    y += (above ? ABOVE : 0) + BAR + LANE_GAP;
  }

  const marks = events.map((ev) => {
    known('event', ev.props, ev.ln);
    own(ev.id, ev.ln);
    const at = position(ev.at, cScope, ev.ln);
    if (at < start || at > end)
      throw new CompileError(
        `event ${ev.id} is at ${niceNum(at)}, off the timeline from ${niceNum(start)} to ${niceNum(end)}. Widen x: or move it.`,
        ev.ln
      );
    const label = labelOf(ev.props, `event ${ev.id}`, ev.ln);
    if (!label) throw new CompileError(`event ${ev.id} needs label: "what happened"`, ev.ln);
    const w = width(label, EVENT_FONT);
    return {
      ev,
      at,
      label,
      x: px(at),
      w,
      anchor: 'start' as 'start' | 'end',
      left: 0,
      right: 0,
      row: 0,
    };
  });
  const placed: typeof marks = [];
  const fits = (m: (typeof marks)[number], row: number, left: number) => {
    const right = left + m.w;
    if (left < 4 - SIDE || right > px(end) + SIDE - 4) return false;
    return !placed.some(
      (o) =>
        (o.row === row && left < o.right + 8 && o.left < right + 8) ||
        (o.row < row && o.left <= m.x && m.x <= o.right) ||
        (o.row > row && left <= o.x && o.x <= right)
    );
  };
  const order = [...marks].sort((p, q) => p.x - q.x);
  let stuck = 0;
  let budget = 5000;
  const place = (i: number): boolean => {
    if (i === order.length) return true;
    const m = order[i];
    for (let row = 0; row < MAX_EVENT_ROWS; row++)
      for (const anchor of ['start', 'end'] as const) {
        const left = anchor === 'start' ? m.x + 4 : m.x - 4 - m.w;
        if (budget-- <= 0 || !fits(m, row, left)) continue;
        Object.assign(m, { anchor, left, right: left + m.w, row });
        placed.push(m);
        if (place(i + 1)) return true;
        placed.pop();
      }
    stuck = Math.max(stuck, i);
    return false;
  };
  if (!place(0)) {
    const m = order[stuck];
    if (stuck === 0)
      throw new CompileError(
        `event ${m.ev.id}'s label is too long for this timeline. Shorten it.`,
        m.ev.ln
      );
    const near = order[stuck - 1];
    throw new CompileError(
      `events at ${niceNum(near.at)} and ${niceNum(m.at)} are too close to label both at this width. Widen x: or drop one.`,
      m.ev.ln
    );
  }
  const eventRows = marks.length ? Math.max(...marks.map((m) => m.row)) + 1 : 0;
  const axisY = y + eventRows * EVENT_ROW + (eventRows ? 6 : 0);
  const bottom = axisY + 6 + TICK_FONT + (xlabel ? 8 + EVENT_FONT : 0);

  const sx = (v: number) => round(v);
  const sy = (pixels: number) => round(-pixels * unit);
  const at = (pixels: number) => round(start + pixels * unit);
  ctx.ir.space = {
    type: 'plane',
    xDomain: [at(-SIDE), at(px(end) + SIDE)],
    yDomain: [sy(bottom + MARGIN), sy(-MARGIN - (marker ? VALUE + 4 : 0))],
    aspect: 'equal',
    fitHeight: true,
    axes: false,
  };
  const alt = s.props.get('alt');
  if (alt !== undefined) {
    if (alt === true || alt.k !== 'str' || !alt.v.trim())
      throw new CompileError('alt: needs a string describing the scene', s.ln);
    ctx.ir.space.alt = alt.v;
  }
  ctx.run(rest, cScope);

  const out: any[] = [];
  const live = (a: number, b: number): ExprIR | undefined =>
    marker && {
      k: 'bin',
      op: 'and',
      l: { k: 'bin', op: '>=', l: { k: 'id', name: marker.id }, r: { k: 'num', v: a } },
      r: { k: 'bin', op: '<=', l: { k: 'id', name: marker.id }, r: { k: 'num', v: b } },
    };
  const dim = (on: ExprIR | undefined): ExprIR | undefined =>
    on && {
      k: 'bin',
      op: '+',
      l: { k: 'num', v: DIM },
      r: { k: 'bin', op: '*', l: { k: 'num', v: 1 - DIM }, r: on },
    };

  for (const bar of bars) {
    const common: any = {};
    ctx.applyCommon(common, bar.sp.props, cScope, bar.sp.ln);
    const on = live(bar.a, bar.b);
    const base = {
      group: [bar.sp.id],
      ...(common.visibleIf && { visibleIf: common.visibleIf }),
    };
    const top = laneTop[bar.lane];
    const rect = {
      type: 'rect',
      x: sx(bar.a),
      y: sy(top + BAR),
      w: round(bar.b - bar.a),
      h: round(BAR * unit),
      opacity: 0,
      strokeWidth: 1,
    };
    out.push({
      ...base,
      ...rect,
      id: `${bar.sp.id}_bar`,
      color: common.color ?? EDGE,
      ...(common.role && { role: common.role }),
      ...(!bar.label && { style: 'dashed' }),
      ...(on && { alpha: dim(on) }),
    });
    if (on)
      out.push({
        ...rect,
        id: `${bar.sp.id}_on`,
        group: [bar.sp.id],
        color: 'primary',
        role: 'primary',
        visibleIf: common.visibleIf ? { k: 'bin', op: 'and', l: on, r: common.visibleIf } : on,
      });
    if (bar.label)
      out.push({
        ...base,
        id: `${bar.sp.id}_label`,
        type: 'label',
        x: bar.inside ? sx((bar.a + bar.b) / 2) : sx(bar.flush ? bar.b : bar.a),
        y: bar.inside ? sy(top + BAR / 2 + SPAN_FONT * 0.35) : sy(top - 5),
        text: bar.label,
        anchor: bar.inside ? 'middle' : bar.flush ? 'end' : 'start',
        fontSize: SPAN_FONT,
        ...(bar.inside && {
          fit: { w: round(bar.b - bar.a - 8 * unit), chars: bar.label.length },
        }),
        color: INK,
        ...(on && { alpha: dim(on) }),
      });
    ctx.groups.set(bar.sp.id, bar.sp.ln);
  }

  for (const m of marks) {
    const common: any = {};
    ctx.applyCommon(common, m.ev.props, cScope, m.ev.ln);
    const base = {
      group: [m.ev.id],
      ...(common.visibleIf && { visibleIf: common.visibleIf }),
    };
    const labelY = axisY - 6 - m.row * EVENT_ROW - EVENT_ROW * 0.4;
    out.push({
      ...base,
      id: `${m.ev.id}_tick`,
      type: 'line',
      x1: sx(m.at),
      y1: sy(axisY),
      x2: sx(m.at),
      y2: sy(labelY - EVENT_FONT * 0.8),
      color: common.color ?? MUTED,
      strokeWidth: 1,
    });
    out.push({
      ...base,
      id: `${m.ev.id}_label`,
      type: 'label',
      x: at(m.anchor === 'start' ? m.left : m.right),
      y: sy(labelY),
      text: m.label,
      anchor: m.anchor,
      fontSize: EVENT_FONT,
      color: common.color ?? INK,
    });
    out.push({
      ...base,
      id: `${m.ev.id}_hit`,
      type: 'rect',
      x: at(m.left - 4),
      y: sy(axisY),
      w: round((m.right - m.left + 8) * unit),
      h: round((axisY - labelY + EVENT_FONT) * unit),
      opacity: 0,
      strokeWidth: 0,
      alpha: 0,
    });
    ctx.groups.set(m.ev.id, m.ev.ln);
  }

  out.push({
    id: '__axis',
    type: 'line',
    x1: start,
    y1: sy(axisY),
    x2: end,
    y2: sy(axisY),
    color: MUTED,
    strokeWidth: 1,
  });
  const first = Math.ceil(start / tick - 1e-9);
  for (let i = first; i * tick <= end + 1e-9; i++) {
    const v = round(i * tick);
    out.push({
      id: `__tick${i - first}`,
      type: 'line',
      x1: v,
      y1: sy(axisY),
      x2: v,
      y2: sy(axisY + 4),
      color: MUTED,
      strokeWidth: 1,
    });
    out.push({
      id: `__tick${i - first}_label`,
      type: 'label',
      x: v,
      y: sy(axisY + 6 + TICK_FONT),
      text: niceNum(v),
      anchor: 'middle',
      fontSize: TICK_FONT,
      color: MUTED,
    });
  }
  if (xlabel)
    out.push({
      id: '__xlabel',
      type: 'label',
      x: round((start + end) / 2),
      y: sy(bottom),
      text: xlabel,
      anchor: 'middle',
      fontSize: EVENT_FONT,
      color: MUTED,
    });

  if (marker) {
    const common: any = {};
    ctx.applyCommon(common, marker.props, cScope, marker.ln);
    const color = common.color ?? 'primary';
    const here: ExprIR = { k: 'id', name: marker.id };
    out.unshift({
      id: `${marker.id}_line`,
      type: 'line',
      x1: here,
      y1: sy(axisY),
      x2: here,
      y2: sy(-HANDLE),
      color,
      strokeWidth: 1.5,
      group: [marker.id],
    });
    out.push({
      id: `${marker.id}_value`,
      type: 'label',
      x: here,
      y: sy(-VALUE),
      text: {
        parts: [
          {
            k: 'call',
            fn: 'fixed',
            args: [here, { k: 'num', v: decimals(markerStep(ctx, marker.id)) }],
          },
        ],
      },
      anchor: 'middle',
      fontSize: EVENT_FONT,
      color,
      group: [marker.id],
    });
    out.push({
      id: `${marker.id}_handle`,
      type: 'point',
      x: here,
      y: sy(-HANDLE),
      color,
      draggable: { axis: 'x', bind: marker.id, snap: markerStep(ctx, marker.id) },
      group: [marker.id],
    });
    ctx.groups.set(marker.id, marker.ln);
  }
  ctx.ir.objects.push(...out);
}

const markerStep = (ctx: EmitCtx, id: string): number => ctx.ir.state[id].step;

const decimals = (step: number) => Math.max(0, -Math.floor(Math.log10(step) + 1e-9));
