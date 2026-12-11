import type { Stmt, PropMap } from '../../ast';
import { CompileError } from '../../errors';
import { asIR, evalFstr, known, suggest } from '../../emit/helpers';
import type { CompileScope } from '../../emit/helpers';
import type { EmitCtx } from '../../emit/ctx';
import type { ParserCtx } from '../../parse/ctx';
import type { ExprIR } from '@/engine/expr';
import { SPEC } from '../../spec';
import { MERMAID } from './mermaid';
import { BAND_GAP, boxLayers, layered, ring } from './layout';
import type { Direction, Edge, Pt } from './layout';
import {
  BASELINE,
  CHAR,
  balanced,
  EDGE,
  INK,
  LINE,
  MUTED,
  REF_WIDTH,
  isFormula,
  longestWord,
  round,
  texChars,
  wrap,
} from './text';

type SceneStmt = Extract<Stmt, { k: 'scene' }>;
type BoxStmt = Extract<Stmt, { k: 'box' }>;
type ArrowStmt = Extract<Stmt, { k: 'arrow' }>;

const MAX_BOXES = 12;
const MAX_TEXT = 50;
const MAX_LABEL = 40;
const MAX_CUTS = 6;
const LINE_CHARS = 34;
const PAD_X = 10;
const PAD_Y = 9;
const GAP = 40;
const LABEL_FONT = 12;
const LABEL_CHAR = LABEL_FONT * 0.62;
const FADED = 0.3;
const CUT_ALPHA = 0.35;
const MARGIN = 14;
const HEIGHT = 420;
const ARABIC_LINE = 24;
const LAYOUTS = ['auto', 'chain', 'tree', 'cycle', 'layered'] as const;
const DIRECTIONS = ['down', 'right'] as const;
const DRAWS = new Set(['object', 'object3', 'annotation', 'circuit', 'magnet']);

export const FLOW_PROPS = ['layout', 'direction'];

const arrowAhead = (p: ParserCtx) => {
  const t = p.tokens;
  return (
    t[p.pos + 1]?.type === 'ARROW' ||
    (t[p.pos + 1]?.type === 'MINUS' && ['ARROW', 'MINUS'].includes(t[p.pos + 2]?.type))
  );
};

function eatArrow(p: ParserCtx): boolean {
  if (p.check('ARROW')) {
    p.pos++;
    return true;
  }
  if (p.check('MINUS') && p.tokens[p.pos + 1]?.type === 'ARROW') {
    p.pos += 2;
    return true;
  }
  if (p.check('MINUS') && p.tokens[p.pos + 1]?.type === 'MINUS') {
    const t = p.peek();
    throw new CompileError('an arrow is ->, like a -> b', t.line, t.col);
  }
  return false;
}

function parseBox(p: ParserCtx, ln: number): Stmt {
  p.eat('IDENT', 'box');
  const t = p.peek();
  if (t.type !== 'IDENT')
    throw new CompileError(
      'a box needs an id before its text, like box a = "Rh− mother"',
      t.line,
      t.col
    );
  const id = p.eatIdent();
  if (!p.check('ASSIGN')) {
    const at = p.peek();
    throw new CompileError(
      `box ${id} needs = and its text, like box ${id} = "short phrase" (or box ${id} = ? for an empty box)`,
      at.line,
      at.col
    );
  }
  p.pos++;
  let text: string | null = null;
  if (p.check('QMARK')) p.pos++;
  else if (p.check('STR')) text = p.eatStr();
  else if (p.check('FSTR')) text = evalFstr(p.eatStr(), {});
  else {
    const at = p.peek();
    throw new CompileError(
      `box ${id}'s text goes in quotes, like box ${id} = "short phrase"`,
      at.line,
      at.col
    );
  }
  const props = p.parsePropsBlock();
  p.endStmt();
  return { k: 'box', id, text, props, ln };
}

function parseArrowStmt(p: ParserCtx, ln: number): Stmt {
  const ids = [p.eatIdent()];
  while (eatArrow(p)) {
    const t = p.peek();
    if (t.type !== 'IDENT')
      throw new CompileError(
        t.type === 'STR'
          ? 'arrows join box ids, not text: declare box b = "..." and write a -> b'
          : `expected a box id after ->, got ${t.type}`,
        t.line,
        t.col
      );
    ids.push(p.eatIdent());
  }
  const props = p.parsePropsBlock();
  p.endStmt();
  return { k: 'arrow', ids, props, ln };
}

export function parseFlowStmt(p: ParserCtx): Stmt | null {
  const t = p.peek();
  if (t.type !== 'IDENT') return p.parseStmt();
  const next = p.tokens[p.pos + 1];
  if (t.raw === 'box') return parseBox(p, t.line);
  if (
    ((t.raw === 'graph' || t.raw === 'flowchart') && next?.type === 'IDENT') ||
    next?.type === 'LB'
  )
    throw new CompileError(MERMAID, t.line, t.col);
  if (arrowAhead(p)) return parseArrowStmt(p, t.line);
  if (next?.type === 'LC')
    throw new CompileError(
      `props go on the line that makes the box: box ${t.raw} = "..." { color: primary }`,
      t.line,
      t.col
    );
  if (t.raw === 'node')
    throw new CompileError(
      'node is a circuit part. In a flow a box is box a = "short phrase"',
      t.line,
      t.col
    );
  if (t.raw === 'arrow' || t.raw === 'edge' || t.raw === 'link')
    throw new CompileError(
      `a flow has no ${t.raw} keyword: join two boxes with their ids, like a -> b`,
      t.line,
      t.col
    );
  const spec = SPEC.find((s) => s.keyword === t.raw);
  if (spec && DRAWS.has(spec.family))
    throw new CompileError(
      `a flow draws only boxes and arrows, so it has no ${t.raw}. Put the words in a box, or on an arrow with label:`,
      t.line,
      t.col
    );
  return p.parseStmt();
}

function propText(props: PropMap, key: string, what: string, ln: number): string | undefined {
  const v = props.get(key);
  if (v === undefined) return undefined;
  if (v === true || v.k !== 'str') throw new CompileError(`${what} ${key}: takes a string`, ln);
  return v.fstr ? evalFstr(v.v, {}) : v.v;
}

function enumProp<T extends string>(
  s: SceneStmt,
  key: string,
  options: readonly T[],
  fallback: T
): T {
  const v = s.props.get(key);
  if (v === undefined) return fallback;
  const word = v !== true && (v.k === 'id' || v.k === 'str') ? (v.k === 'id' ? v.name : v.v) : '';
  if (!options.includes(word as T))
    throw new CompileError(
      `${key}: takes ${options.join(', ')}${word ? suggest(word, options) : ''}`,
      s.ln
    );
  return word as T;
}

function loopOrder(n: number, edges: Edge[]): number[] | null {
  if (edges.length !== n) return null;
  const next = new Array(n).fill(-1);
  for (const [a, b] of edges) {
    if (next[a] !== -1) return null;
    next[a] = b;
  }
  const order = [0];
  while (order.length < n) {
    const v = next[order[order.length - 1]];
    if (v === -1 || order.includes(v)) return null;
    order.push(v);
  }
  return next[order[n - 1]] === 0 ? order : null;
}

function truthTable(n: number, edges: Edge[], cutOf: number[], needsAll: boolean[]) {
  const hasIn = (v: number) => edges.some(([, b]) => b === v);
  const roots = [...Array(n).keys()].filter((v) => !hasIn(v));
  const reach = (live: (i: number) => boolean): boolean[] => {
    const lit = new Array(n).fill(false);
    roots.forEach((r) => (lit[r] = true));
    for (let changed = true; changed; ) {
      changed = false;
      for (let v = 0; v < n; v++) {
        if (lit[v]) continue;
        const ins = edges.flatMap(([a, b], i) => (b === v ? [i] : []));
        const on = (i: number) => live(i) && lit[edges[i][0]];
        if (needsAll[v] ? ins.every(on) : ins.some(on)) {
          lit[v] = true;
          changed = true;
        }
      }
    }
    return lit;
  };
  const always = reach(() => true).map((r) => !r);
  return (bits: number) => {
    const lit = reach((i) => cutOf[i] < 0 || !(bits & (1 << cutOf[i])));
    return lit.map((l, v) => l || always[v]);
  };
}

type Cond = boolean | ExprIR;

const not = (e: ExprIR): ExprIR => ({ k: 'un', op: 'not', e });
const both = (l: Cond, r: Cond): Cond =>
  l === false || r === false
    ? false
    : l === true
      ? r
      : r === true
        ? l
        : { k: 'bin', op: 'and', l, r };
const either = (l: Cond, r: Cond): Cond =>
  l === true || r === true
    ? true
    : l === false
      ? r
      : r === false
        ? l
        : { k: 'bin', op: 'or', l, r };

function condOf(table: (bits: number) => boolean, vars: ExprIR[]): Cond {
  const rec = (i: number, bits: number): Cond => {
    if (i === vars.length) return table(bits);
    const lo = rec(i + 1, bits);
    const hi = rec(i + 1, bits | (1 << i));
    if (JSON.stringify(lo) === JSON.stringify(hi)) return lo;
    return either(both(vars[i], hi), both(not(vars[i]), lo));
  };
  return rec(0, 0);
}

const fade = (lit: Cond, low: number): ExprIR | undefined =>
  lit === true
    ? undefined
    : lit === false
      ? { k: 'num', v: low }
      : {
          k: 'bin',
          op: '+',
          l: { k: 'num', v: low },
          r: { k: 'bin', op: '*', l: { k: 'num', v: 1 - low }, r: lit },
        };

const times = (a: ExprIR | undefined, b: ExprIR | undefined): ExprIR | undefined =>
  a && b ? { k: 'bin', op: '*', l: a, r: b } : (a ?? b);

const andIR = (a: ExprIR | undefined, b: ExprIR | undefined): ExprIR | undefined =>
  a && b ? { k: 'bin', op: 'and', l: a, r: b } : (a ?? b);

export function emitFlow(s: SceneStmt, cScope: CompileScope, ctx: EmitCtx): void {
  const boxes = s.children.filter((c): c is BoxStmt => c.k === 'box');
  const arrows = s.children.filter((c): c is ArrowStmt => c.k === 'arrow');
  const rest = s.children.filter((c) => c.k !== 'box' && c.k !== 'arrow');
  if (ctx.link.stateOnly) {
    ctx.run(rest, cScope);
    return;
  }
  for (const key of s.props.keys()) {
    if (key === 'x' || key === 'y' || key === 'x.axis' || key === 'y.axis')
      throw new CompileError('a flow sizes itself, so it takes no x: or y:', s.ln);
    if (![...FLOW_PROPS, 'alt'].includes(key))
      throw new CompileError(
        `a flow takes layout:, direction: and alt:, not ${key}${suggest(key, FLOW_PROPS)}`,
        s.ln
      );
  }
  const layout = enumProp(s, 'layout', LAYOUTS, 'auto');
  const dir: Direction = enumProp(s, 'direction', DIRECTIONS, 'down');

  if (!boxes.length)
    throw new CompileError(
      'a flow needs boxes and arrows: box a = "first", box b = "second", then a -> b',
      s.ln
    );
  if (boxes.length > MAX_BOXES)
    throw new CompileError(
      `this flow has ${boxes.length} boxes. Past ${MAX_BOXES} nobody reads it: split it into two scenes, or fold a run of boxes into one.`,
      s.ln
    );
  const index = new Map<string, number>();
  for (const b of boxes) {
    if (index.has(b.id))
      throw new CompileError(`there are two boxes called ${b.id}; give each box its own id`, b.ln);
    index.set(b.id, index.size);
    if (b.text === null) continue;
    if (!b.text.trim())
      throw new CompileError(
        `box ${b.id} has no text; write box ${b.id} = ? for an empty box`,
        b.ln
      );
    if (b.text.includes('$') && !isFormula(b.text))
      throw new CompileError(
        `box ${b.id} mixes words and a $...$ formula. A box holds plain text or one formula, not both`,
        b.ln
      );
    if (b.text.length > MAX_TEXT)
      throw new CompileError(
        `this box has ${b.text.length} characters. A box holds a short phrase, at most ${MAX_TEXT}; put the rest in the text around the scene.`,
        b.ln
      );
  }
  if (boxes.length >= 2 && !arrows.length)
    throw new CompileError(
      `a flow needs arrows: after the boxes, join them by id, like ${boxes[0].id} -> ${boxes[1].id}`,
      s.ln
    );
  if (boxes.length < 2)
    throw new CompileError('a flow needs at least two boxes joined by an arrow, a -> b', s.ln);

  const edges: Edge[] = [];
  const edgeStmt: ArrowStmt[] = [];
  const seen = new Map<string, number>();
  for (const a of arrows) {
    for (const id of a.ids)
      if (!index.has(id))
        throw new CompileError(
          `${a.ids.join(' -> ')}: there is no box "${id}"${suggest(id, index.keys())}. Declare it first: box ${id} = "..."`,
          a.ln
        );
    if (a.ids.length > 2 && a.props.has('label'))
      throw new CompileError(
        'label: names one arrow; give it its own line, like a -> b { label: "..." }',
        a.ln
      );
    for (let i = 0; i + 1 < a.ids.length; i++) {
      const [from, to] = [a.ids[i], a.ids[i + 1]];
      if (from === to)
        throw new CompileError(
          `${from} -> ${to} joins a box to itself; an arrow joins two boxes`,
          a.ln
        );
      const key = `${from}_${to}`;
      if (seen.has(key))
        throw new CompileError(
          `${from} -> ${to} is drawn twice (lines ${seen.get(key)} and ${a.ln}). Keep one and put both props on it.`,
          a.ln
        );
      if (index.has(key))
        throw new CompileError(
          `the arrow ${from} -> ${to} is called ${key}, and so is a box; rename the box`,
          a.ln
        );
      seen.set(key, a.ln);
      edges.push([index.get(from)!, index.get(to)!]);
      edgeStmt.push(a);
    }
  }
  const n = boxes.length;
  for (const b of boxes)
    if (!edges.some(([p, q]) => p === index.get(b.id) || q === index.get(b.id)))
      throw new CompileError(`box ${b.id} has no arrows. Join it to the flow or drop it.`, b.ln);

  const loop = loopOrder(n, edges);
  const ins = (v: number) => edges.filter(([, q]) => q === v).length;
  const outs = (v: number) => edges.filter(([p]) => p === v).length;
  const named = (v: number) => boxes[v].id;
  if (layout === 'cycle' && !loop) {
    const all = [...Array(n).keys()];
    const dead = all.find((v) => outs(v) === 0);
    const cold = all.find((v) => ins(v) === 0);
    const busy = all.find((v) => outs(v) > 1 || ins(v) > 1);
    const why =
      dead !== undefined
        ? `${named(dead)} has no arrow out`
        : cold !== undefined
          ? `${named(cold)} has no arrow in`
          : busy !== undefined
            ? `${named(busy)} has more than one arrow ${outs(busy) > 1 ? 'out' : 'in'}`
            : 'the arrows make more than one loop';
    throw new CompileError(
      `layout: cycle needs one loop through every box; ${why}. Leave layout out and the flow picks one.`,
      s.ln
    );
  }
  if (layout === 'tree' || layout === 'chain') {
    const two = [...Array(n).keys()].find((v) => ins(v) > 1);
    if (two !== undefined)
      throw new CompileError(
        `layout: ${layout} needs at most one arrow into each box, and ${named(two)} has ${ins(two)}. Leave layout out and the flow picks one.`,
        s.ln
      );
    if (loop || edges.length >= n)
      throw new CompileError(
        `layout: ${layout} can't hold a loop. Leave layout out and the flow picks one.`,
        s.ln
      );
    const fork = [...Array(n).keys()].find((v) => outs(v) > 1);
    if (layout === 'chain' && fork !== undefined)
      throw new CompileError(
        `layout: chain needs one line of boxes, and ${named(fork)} has ${outs(fork)} arrows out. Use layout: tree, or leave layout out.`,
        s.ln
      );
  }

  for (const b of boxes) {
    known('box', b.props, b.ln);
    if (b.props.has('needs')) {
      const v = b.props.get('needs')!;
      if (v === true || v.k !== 'id' || v.name !== 'all')
        throw new CompileError(`box ${b.id} needs: takes all, like needs: all`, b.ln);
      if (ins(index.get(b.id)!) < 2)
        throw new CompileError(
          `needs: all only matters on a box with two or more arrows in, and ${b.id} has ${ins(index.get(b.id)!)}`,
          b.ln
        );
    }
  }
  for (const a of arrows) {
    known('arrow', a.props, a.ln);
    const label = propText(a.props, 'label', 'arrow', a.ln);
    if (label && label.length > MAX_LABEL)
      throw new CompileError(
        `this arrow label has ${label.length} characters; keep it under ${MAX_LABEL}, a few words`,
        a.ln
      );
  }

  ctx.ir.space = {
    type: 'plane',
    xDomain: [0, 1],
    yDomain: [0, 1],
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

  const cutExprs: ExprIR[] = [];
  const cutVar = new Map<ArrowStmt, number>();
  for (const a of arrows) {
    const v = a.props.get('cut');
    if (v === undefined) continue;
    if (v === true) throw new CompileError('cut: takes a condition, like cut: given', a.ln);
    cutVar.set(a, cutExprs.length);
    cutExprs.push(asIR(ctx.lowerR(v, cScope, a.ln)));
  }
  const cutOf = edgeStmt.map((a) => cutVar.get(a) ?? -1);
  if (cutExprs.length > MAX_CUTS)
    throw new CompileError(
      `this flow has ${cutExprs.length} arrows with cut:; keep it to ${MAX_CUTS} or fewer`,
      s.ln
    );
  const needsAll = boxes.map((b) => b.props.has('needs'));
  const table = truthTable(n, edges, cutOf, needsAll);
  const lit = [...Array(n).keys()].map((v) => condOf((bits) => table(bits)[v], cutExprs));

  const formula = boxes.map((b) => b.text !== null && isFormula(b.text));
  const texts = boxes.map((b, i) => (b.text === null || formula[i] ? '' : b.text));
  const wordChars = Math.max(
    8,
    ...texts.map(longestWord),
    ...boxes.map((b, i) => (formula[i] ? Math.ceil(texChars(b.text!) * 1.15) : 0))
  );
  const lineH = texts.some((t) => /[\u0600-\u06ff]/.test(t)) ? ARABIC_LINE : LINE;
  let fewest = wordChars;
  while (texts.some((t) => wrap(t, fewest).length > 3)) fewest++;
  const longest = Math.max(...texts.map((t) => t.length));
  const sized = (across: number, spare = 0) => {
    const room = Math.floor(
      ((REF_WIDTH - spare - (across - 1) * 36) / across - 4 - 2 * PAD_X) / CHAR
    );
    const chars = Math.max(fewest, Math.min(room, longest, LINE_CHARS));
    const lines = texts.map((t) => balanced(t, chars));
    const rows = Math.max(1, ...lines.map((l) => l.length));
    return { chars, lines, box: { w: chars * CHAR + 4 + 2 * PAD_X, h: rows * lineH + 2 * PAD_Y } };
  };

  const labels = edgeStmt.map((a) => propText(a.props, 'label', 'arrow', a.ln));
  const longestLabel = Math.max(0, ...labels.map((l) => (l ? l.length * LABEL_CHAR : 0)));
  const circular = loop && layout !== 'layered' && layout !== 'tree' && layout !== 'chain';
  const layers = boxLayers(n, edges);
  const depth = Math.max(...layers) + 1;
  const gap =
    dir === 'right' && !circular
      ? Math.max(GAP + 8, longestLabel + 44)
      : labels.some(Boolean)
        ? GAP + 16
        : GAP;

  let bands = 1;
  let size = circular
    ? sized(n <= 4 ? 2 : 3)
    : dir === 'down'
      ? sized(widest(layers, 0, depth))
      : sized(depth, (depth - 1) * (gap - 36));
  if (!circular) {
    let best = -1;
    for (let b = 1; b <= Math.min(3, Math.floor(depth / 2)); b++) {
      const per = Math.ceil(depth / b);
      let across = 0;
      for (let l = 0; l < depth; l += per) across += widest(layers, l, l + per);
      const option =
        dir === 'down' ? sized(across, (b - 1) * BAND_GAP) : sized(per, (per - 1) * (gap - 36));
      const stacked = across * option.box[dir === 'down' ? 'w' : 'h'] + (across - b) * 28;
      const lined = per * option.box[dir === 'down' ? 'h' : 'w'] + (per - 1) * gap;
      const [width, height] =
        dir === 'down'
          ? [stacked + (b - 1) * BAND_GAP, lined]
          : [lined, stacked + (b - 1) * BAND_GAP];
      const scale = Math.min(1, REF_WIDTH / width, HEIGHT / height);
      if (scale > best + 0.04) {
        best = scale;
        bands = b;
        size = option;
      }
    }
  }
  const { chars, lines, box } = size;
  const placed = circular
    ? ring(loop!, edges, box, n <= 4 ? 0.75 : 0.62)
    : layered(n, edges, box, dir, gap, bands);

  const mid: Pt = [
    placed.centers.reduce((t, c) => t + c[0], 0) / n,
    placed.centers.reduce((t, c) => t + c[1], 0) / n,
  ];
  const marks = placed.paths.map((pts, i) => (labels[i] ? labelAt(pts, mid, labels[i]!) : null));

  const xs: number[] = [];
  const ys: number[] = [];
  for (const [x, y] of placed.centers) {
    xs.push(x - box.w / 2, x + box.w / 2);
    ys.push(y - box.h / 2, y + box.h / 2);
  }
  for (const [x, y] of placed.paths.flat()) {
    xs.push(x);
    ys.push(y);
  }
  for (const m of marks) {
    if (!m) continue;
    const w = m.text.length * LABEL_CHAR;
    const x0 = m.anchor === 'start' ? m.x : m.anchor === 'end' ? m.x - w : m.x - w / 2;
    xs.push(x0, x0 + w);
    ys.push(m.y - LABEL_FONT, m.y + 4);
  }
  let [x0, x1] = [Math.min(...xs) - MARGIN, Math.max(...xs) + MARGIN];
  const [y0, y1] = [Math.min(...ys) - MARGIN, Math.max(...ys) + MARGIN];
  if (x1 - x0 < REF_WIDTH) {
    const pad = (REF_WIDTH - (x1 - x0)) / 2;
    x0 -= pad;
    x1 += pad;
  }
  ctx.ir.space.xDomain = [round(x0), round(x1)];
  ctx.ir.space.yDomain = [round(-y1), round(-y0)];

  const out: any[] = [];
  const shown: (ExprIR | undefined)[] = [];
  const boxObjects: any[] = [];
  boxes.forEach((b, v) => {
    const common: any = {};
    ctx.applyCommon(common, b.props, cScope, b.ln);
    shown.push(common.visibleIf);
    const alpha = times(fade(lit[v], FADED), common.alpha);
    const base = {
      ...(common.visibleIf && { visibleIf: common.visibleIf }),
      ...(alpha && { alpha }),
      group: [b.id],
    };
    const [cx, cy] = placed.centers[v];
    boxObjects.push({
      ...base,
      id: `${b.id}_box`,
      type: 'rect',
      x: round(cx - box.w / 2),
      y: round(-cy - box.h / 2),
      w: round(box.w),
      h: round(box.h),
      opacity: 0,
      strokeWidth: 1,
      color: common.color ?? EDGE,
      ...(common.role && { role: common.role }),
      ...(b.text === null && { style: 'dashed' }),
    });
    if (formula[v])
      boxObjects.push({
        ...base,
        id: `${b.id}_t0`,
        type: 'label',
        x: round(cx),
        y: round(-cy - BASELINE),
        text: b.text,
        tex: true,
        fontSize: 16,
        anchor: 'middle',
        color: INK,
      });
    else
      lines[v].forEach((line, i) =>
        boxObjects.push({
          ...base,
          id: `${b.id}_t${i}`,
          type: 'label',
          x: round(cx),
          y: round(-(cy + (i - (lines[v].length - 1) / 2) * lineH + BASELINE)),
          text: line,
          anchor: 'middle',
          fit: { w: round(chars * CHAR + 4), chars },
          color: INK,
        })
      );
    ctx.groups.set(b.id, b.ln);
  });

  placed.paths.forEach((pts, i) => {
    const a = edgeStmt[i];
    const [p, q] = edges[i];
    const id = `${boxes[p].id}_${boxes[q].id}`;
    const common: any = {};
    ctx.applyCommon(common, a.props, cScope, a.ln);
    const show = andIR(common.visibleIf, andIR(shown[p], shown[q]));
    const color = common.color ?? MUTED;
    const live = times(fade(lit[p], FADED), common.alpha);
    const cut = cutOf[i] >= 0 ? cutExprs[cutOf[i]] : undefined;
    const draw = (suffix: string, when: ExprIR | undefined, extra: object) =>
      pts.slice(1).forEach((end, j) =>
        out.push({
          id: `${id}_${suffix}${j}`,
          type: j === pts.length - 2 ? 'vector' : 'line',
          x1: round(pts[j][0]),
          y1: round(-pts[j][1]),
          x2: round(end[0]),
          y2: round(-end[1]),
          color,
          ...(common.role && { role: common.role }),
          strokeWidth: 1.25,
          group: [id],
          ...(when && { visibleIf: when }),
          ...extra,
        })
      );
    draw('s', andIR(show, cut && not(cut)), {
      ...(common.style && { style: common.style }),
      ...(live && { alpha: live }),
    });
    if (cut) draw('c', andIR(show, cut), { style: 'dashed', alpha: CUT_ALPHA });
    const mark = marks[i];
    const hit = mark ?? labelAt(pts, mid, '');
    out.push({
      id: `${id}_hit`,
      type: 'rect',
      x: round(hit.cx - 12),
      y: round(-hit.cy - 12),
      w: 24,
      h: 24,
      opacity: 0,
      strokeWidth: 0,
      alpha: 0,
      group: [id],
      ...(show && { visibleIf: show }),
    });
    if (mark)
      out.push({
        id: `${id}_label`,
        type: 'label',
        x: round(mark.x),
        y: round(-mark.y),
        text: mark.text,
        anchor: mark.anchor,
        fontSize: LABEL_FONT,
        color: MUTED,
        group: [id],
        ...(show && { visibleIf: show }),
        ...((cut || live) && {
          alpha: cut
            ? {
                k: 'bin',
                op: '+',
                l: { k: 'num', v: CUT_ALPHA },
                r: {
                  k: 'bin',
                  op: '*',
                  l: {
                    k: 'bin',
                    op: '-',
                    l: live ?? { k: 'num', v: 1 },
                    r: { k: 'num', v: CUT_ALPHA },
                  },
                  r: not(cut),
                },
              }
            : live,
        }),
      });
    ctx.groups.set(id, a.ln);
    ctx.joins.set(id, [boxes[p].id, boxes[q].id]);
  });
  ctx.ir.objects.push(...out, ...boxObjects);
}

function labelAt(pts: Pt[], mid: Pt, text: string) {
  let k = 0;
  for (let j = 1; j + 1 < pts.length; j++)
    if (
      Math.hypot(pts[j + 1][0] - pts[j][0], pts[j + 1][1] - pts[j][1]) >
      Math.hypot(pts[k + 1][0] - pts[k][0], pts[k + 1][1] - pts[k][1])
    )
      k = j;
  const [a, b] = [pts[k], pts[k + 1]];
  const cx = (a[0] + b[0]) / 2;
  const cy = (a[1] + b[1]) / 2;
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  let nx = -(b[1] - a[1]) / len;
  let ny = (b[0] - a[0]) / len;
  if (nx * (cx - mid[0]) + ny * (cy - mid[1]) < 0 || (Math.abs(cx - mid[0]) < 1 && nx < 0)) {
    nx = -nx;
    ny = -ny;
  }
  const anchor: 'start' | 'middle' | 'end' =
    Math.abs(nx) < 0.35 ? 'middle' : nx > 0 ? 'start' : 'end';
  const w = text.length * LABEL_CHAR;
  const left = anchor === 'start' ? 0 : anchor === 'end' ? -w : -w / 2;
  const corners: Pt[] = [
    [left, -LABEL_FONT * 0.8],
    [left + w, -LABEL_FONT * 0.8],
    [left, LABEL_FONT * 0.25],
    [left + w, LABEL_FONT * 0.25],
  ];
  const reach = 6 - Math.min(...corners.map(([px, py]) => px * nx + py * ny));
  const x = cx + nx * reach;
  const y = cy + ny * reach;
  return { x, y, cx, cy, text, anchor };
}

function widest(layers: number[], from: number, to: number): number {
  let most = 0;
  for (let l = from; l < to; l++) most = Math.max(most, layers.filter((x) => x === l).length);
  return most;
}
