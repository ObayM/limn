import type { Expr, PropMap, Stmt } from '../../ast';
import { CompileError } from '../../errors';
import { cNum, evalId, known, niceNum, suggest } from '../../emit/helpers';
import type { CompileScope } from '../../emit/helpers';
import type { EmitCtx } from '../../emit/ctx';
import type { ParserCtx } from '../../parse/ctx';
import { outside, own, solid, span } from './chart';

type Bars = Extract<Stmt, { k: 'bars' }>;

const WIDTH = 0.6;
const FILL = 0.55;
const MAX_BARS = 12;
const EXAMPLE = 'bars sales { "Jan": 120, "Feb": 98, "Mar": 135 }';
const PROPS = ['color', 'show', 'alpha'];

export function parseBars(p: ParserCtx, ln: number): Stmt {
  p.eat('IDENT', 'bars');
  const t = p.peek();
  if (t.type !== 'IDENT')
    throw new CompileError(`bars need an id first, like ${EXAMPLE}`, t.line, t.col);
  const id = p.parseId();
  if (p.check('ASSIGN'))
    throw new CompileError(
      `bars take their data in braces, with no =: bars ${t.raw} { "Jan": 120, "Feb": 98 }`,
      t.line,
      t.col
    );
  if (!p.check('LC'))
    throw new CompileError(
      `bars ${t.raw} needs its data in braces, like ${EXAMPLE}`,
      t.line,
      t.col
    );
  p.pos++;
  p.skipNL();
  const data: Bars['data'] = [];
  const props: PropMap = new Map();
  while (!p.check('RC') && !p.check('EOF')) {
    const k = p.peek();
    if (k.type === 'STR') {
      p.pos++;
      if (!p.check('COLON'))
        throw new CompileError(
          `bars ${t.raw}: "${k.raw}" needs its value after a colon, "${k.raw}": 120`,
          k.line,
          k.col
        );
      p.pos++;
      data.push({ label: k.raw, value: p.parseExpr(), ln: k.line });
    } else {
      const key = p.eatIdent();
      let value: Expr | true = true;
      if (p.check('COLON')) {
        p.pos++;
        value = p.parseExpr();
      }
      if (!PROPS.includes(key)) throw notAProp(t.raw, key, value, k.line);
      props.set(key, value);
    }
    if (p.check('COMMA')) p.pos++;
    p.skipNL();
  }
  p.eat('RC');
  p.endStmt();
  return { k: 'bars', id, data, props, ln };
}

function notAProp(id: string, key: string, v: Expr | true, ln: number) {
  if (['labels', 'values', 'data', 'categories'].includes(key))
    return new CompileError(
      `bars ${id} takes each bar as "category": value, not ${key}: lists. Write bars ${id} { "Jan": 120, "Feb": 98 }`,
      ln
    );
  const hint =
    v !== true && v.k === 'num'
      ? `; a category goes in quotes, "${key}": ${niceNum(v.v)}`
      : `; bars take "category": value pairs and ${PROPS.join(', ')}${suggest(key, PROPS)}`;
  return new CompileError(`bars has no "${key}" property${hint}`, ln);
}

export function barsRoom(children: Stmt[], cScope: CompileScope): { x: Expr; y: Expr } | undefined {
  const bars = children.find((c): c is Bars => c.k === 'bars');
  if (!bars?.data.length) return;
  const values = bars.data.map((d) => (d.value.k === 'str' ? 0 : cNum(d.value, cScope, d.ln)));
  const [lo, hi] = [Math.min(0, ...values), Math.max(0, ...values)];
  const pad = 0.05 * (hi - lo || 1);
  const [y0, y1] = span(lo < 0 ? lo - pad : 0, hi > 0 ? hi + pad : 0);
  const list = (a: number, b: number): Expr => ({
    k: 'list',
    items: [
      { k: 'num', v: a },
      { k: 'num', v: b },
    ],
  });
  return { x: list(0, bars.data.length + 1), y: list(y0, y1) };
}

export function emitBars(s: Bars, cScope: CompileScope, ctx: EmitCtx) {
  known('bars', s.props, s.ln);
  ctx.fits('bars', s.props, s.ln);
  const id = evalId(s.id, cScope, s.ln);
  const n = s.data.length;
  if (n < 2) throw new CompileError(`bars ${id} needs two or more bars, like ${EXAMPLE}`, s.ln);
  if (n > MAX_BARS)
    throw new CompileError(
      `bars ${id} has ${n} bars; ${MAX_BARS} is the most that stay readable on a phone. Group some together`,
      s.ln
    );
  const seen = new Set<string>();
  for (const d of s.data) {
    if (!d.label.trim()) throw new CompileError(`bars ${id}: a bar needs a category name`, d.ln);
    if (seen.has(d.label))
      throw new CompileError(`bars ${id} has "${d.label}" twice; each category is one bar`, d.ln);
    seen.add(d.label);
  }
  const values = s.data.map((d) => {
    if (d.value.k === 'str')
      throw new CompileError(
        `bars ${id}: "${d.label}" takes a number, not a string. Write "${d.label}": ${Number(d.value.v) || 0}`,
        d.ln
      );
    return cNum(
      d.value,
      cScope,
      d.ln,
      (name) => `bars ${id} need fixed numbers, and "${name}" changes as the scene runs`
    );
  });
  if (ctx.zoom.x || ctx.zoom.y)
    throw new CompileError(
      `bars ${id} need a scene with fixed x: and y:, and this one zooms`,
      s.ln
    );
  if (ctx.ir.space.xTicks)
    throw new CompileError(
      `a scene holds one bars; put every category in bars ${id}, or use a second scene`,
      s.ln
    );
  const { xDomain, yDomain } = ctx.ir.space as {
    xDomain: [number, number];
    yDomain: [number, number];
  };
  if (xDomain[0] > 1 - WIDTH / 2 || xDomain[1] < n + WIDTH / 2)
    throw new CompileError(
      `bars ${id} stand at x = 1 to ${n}, and the scene's x: [${niceNum(xDomain[0])}, ${niceNum(xDomain[1])}] cuts them off. Leave x: out and the bars set it`,
      s.ln
    );
  const cut = outside([0, ...values], yDomain, 'y');
  if (cut) throw new CompileError(`bars ${id} ${cut}, or leave y: out and the bars set it`, s.ln);
  own(ctx, id, s.ln);
  ctx.ir.space.chart = true;

  const common: any = {};
  ctx.applyCommon(common, s.props, cScope, s.ln);
  values.forEach((v, i) =>
    ctx.ir.objects.push(
      solid({
        id: `${id}_${i + 1}`,
        type: 'rect',
        group: [id],
        x: i + 1 - WIDTH / 2,
        y: Math.min(0, v),
        w: WIDTH,
        h: Math.abs(v),
        opacity: FILL,
        strokeWidth: 0,
        color: common.color ?? 'primary',
        ...(common.alpha !== undefined && { alpha: common.alpha }),
        ...(common.visibleIf && { visibleIf: common.visibleIf }),
      })
    )
  );
  ctx.ir.space.xTicks = s.data.map((d, i) => ({ x: i + 1, label: d.label }));
  ctx.ir.space.grid = true;
}
