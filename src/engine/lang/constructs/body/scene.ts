import type { Expr, Stmt, PropMap } from '../../ast';
import { evalExpr, CONSTS } from '@/engine/expr';
import type { ExprIR, Value } from '@/engine/expr';
import { CompileError } from '../../errors';
import { roleColor, isColorToken, COLOR_TOKENS } from '@/engine/roles';
import { suggest, freeIds, fixedName, cNum, asIR, cBool } from '../../emit/helpers';
import type { CompileScope } from '../../emit/helpers';
import type { EmitCtx } from '../../emit/ctx';
import { SPACE_MODULES, spaceModule } from '../../emit/space';
import type { ParserCtx } from '../../parse/ctx';
import { DIAGRAMS } from '../diagram';
import { barsRoom } from '../objects/bars';
import { SPACES } from '../../spec/types';

export function emitSpace(
  s: Extract<Stmt, { k: 'scene' }>,
  cScope: CompileScope,
  ctx: EmitCtx
): void {
  const diagram = DIAGRAMS[s.spaceType];
  if (diagram) return diagram.emit(s, cScope, ctx);
  if (ctx.link.stateOnly) {
    ctx.run(s.children, cScope);
    return;
  }
  const room = s.spaceType === 'plane' ? barsRoom(s.children, cScope) : undefined;
  const xV = s.props.get('x') ?? room?.x;
  const yV = s.props.get('y') ?? room?.y;
  if (!xV || xV === true || xV.k !== 'list')
    throw new CompileError('scene needs x: [min, max]', s.ln);
  const isNumberline = s.spaceType === 'numberline';
  ctx.domain = spaceModule(s.spaceType);
  for (const m of SPACE_MODULES)
    for (const key of m.props)
      if (s.props.has(key) && m !== ctx.domain)
        throw new CompileError(`${key}: only means something in a scene ${m.space}`, s.ln);
  const own = ctx.domain?.open(s, cScope);
  if (!isNumberline && (!yV || yV === true || yV.k !== 'list'))
    throw new CompileError('scene needs y: [min, max]', s.ln);
  const live = (e: Expr) => freeIds(e).some((n) => !fixedName(n, cScope));
  const xLive = xV.items.some(live);
  const yLive = yV && yV !== true && yV.k === 'list' && yV.items.some(live);
  if ((xLive || yLive) && isNumberline)
    throw new CompileError('a numberline cannot zoom; its x: must be constant', s.ln);
  if ((xLive || yLive) && ctx.domain) throw new CompileError(ctx.domain.zoom, s.ln);
  const xD = xLive
    ? ([0, 1] as [number, number])
    : (xV.items.map((e) => cNum(e, cScope, s.ln)) as [number, number]);
  const yD =
    yV && yV !== true && yV.k === 'list'
      ? yLive
        ? ([0, 1] as [number, number])
        : (yV.items.map((e) => cNum(e, cScope, s.ln)) as [number, number])
      : undefined;
  const is3 = s.spaceType === 'space3';
  const zV = s.props.get('z');
  if (is3 && (!zV || zV === true || zV.k !== 'list'))
    throw new CompileError('a space3 scene needs z: [min, max]', s.ln);
  if (!is3 && zV) throw new CompileError('z: only means something in a space3 scene', s.ln);
  const zD =
    zV && zV !== true && zV.k === 'list'
      ? (zV.items.map((e) => cNum(e, cScope, s.ln)) as [number, number])
      : undefined;
  for (const [axis, d] of [['x', xD], ['y', yD], ['z', zD]] as const)
    if (d && !(d[0] < d[1])) throw new CompileError(`${axis}: [min, max] needs min below max`, s.ln);
  const camRaw = s.props.get('camera');
  if (camRaw && !is3)
    throw new CompileError('camera: only means something in a space3 scene', s.ln);
  if (camRaw && camRaw !== true && (camRaw.k !== 'list' || camRaw.items.length !== 2))
    throw new CompileError('camera: [azimuth, elevation] in degrees', s.ln);
  const axesRaw = s.props.get('axes');
  const axesV = axesRaw === undefined || axesRaw === true ? true : cBool(axesRaw, cScope, s.ln);
  const aspectV = s.props.get('aspect');
  if (aspectV !== undefined) {
    if (aspectV === true || aspectV.k !== 'id' || aspectV.name !== 'equal')
      throw new CompileError('aspect must be "equal"', s.ln);
    if (isNumberline) throw new CompileError('aspect: equal has no meaning on a numberline', s.ln);
  }
  ctx.ir.space = {
    type: s.spaceType,
    xDomain: xD,
    ...(yD && { yDomain: yD }),
    ...(zD && { zDomain: zD }),
    ...(s.props.has('grid') && { grid: true }),
    ...(s.props.has('axes') && { axes: axesV !== false }),
    ...(aspectV !== undefined && { aspect: 'equal' }),
    ...own,
  };
  const altV = s.props.get('alt');
  if (altV !== undefined) {
    if (altV === true || altV.k !== 'str' || !altV.v.trim())
      throw new CompileError('alt: needs a string describing the scene', s.ln);
    ctx.ir.space.alt = altV.v;
  }
  const AXIS_PROPS = ['name', 'unit', 'quantity'];
  for (const axis of ['x', 'y'] as const) {
    const raw = s.props.get(`${axis}.axis`);
    if (raw === undefined) continue;
    if (raw === true || raw.k !== 'dict')
      throw new CompileError(`${axis}: [min, max] { ... } takes name, unit and quantity`, s.ln);
    if (s.spaceType !== 'plane' && s.spaceType !== 'numberline')
      throw new CompileError(
        `${axis}: { ... } names the axis of a plane or a numberline, not a ${s.spaceType}`,
        s.ln
      );
    if (axis === 'y' && isNumberline)
      throw new CompileError('a numberline has one axis, so only x: takes a name', s.ln);
    const title: { name?: string; unit?: string; color?: string } = {};
    for (const [k, v] of raw.entries) {
      if (k === 'name' || k === 'unit') {
        if (v.k !== 'str' || !v.v.trim())
          throw new CompileError(
            `${axis}: ${k}: needs a string, like ${k === 'name' ? 'name: "I"' : 'unit: "A"'}`,
            s.ln
          );
        title[k] = v.v;
      } else if (k === 'quantity') {
        const c = v.k === 'id' ? roleColor(v.name, ctx.roles) : undefined;
        if (!c || !isColorToken(c))
          throw new CompileError(
            `${axis}: quantity: takes a colour role or a colour, like quantity: current${v.k === 'id' ? suggest(v.name, [...Object.keys(ctx.roles), ...COLOR_TOKENS]) : ''}`,
            s.ln
          );
        title.color = c;
      } else if (k === 'label' || k === 'title')
        throw new CompileError(
          `an axis title goes on its own line in the scene: ${axis}label: "..."`,
          s.ln
        );
      else
        throw new CompileError(
          `${axis}: { ${k} } is not an axis prop; an axis takes name, unit and quantity${suggest(k, AXIS_PROPS)}`,
          s.ln
        );
    }
    if (!title.name && !title.unit)
      throw new CompileError(`${axis}: { ... } needs a name: or a unit: to show`, s.ln);
    ctx.ir.space[`${axis}Axis`] = title;
  }
  for (const axis of ['x', 'y'] as const) {
    const v = s.props.get(`${axis}label`);
    if (v === undefined) continue;
    if (v === true || v.k !== 'str' || !v.v.trim())
      throw new CompileError(
        `${axis}label: takes the axis title in quotes, like ${axis}label: "${axis === 'x' ? 'time (s)' : 'rate (% of fastest)'}"`,
        s.ln
      );
    if (s.spaceType !== 'plane' && !(isNumberline && axis === 'x'))
      throw new CompileError(
        isNumberline
          ? 'a numberline has one axis, so only xlabel: names it'
          : `${axis}label: names an axis of a scene plane, and a ${s.spaceType} has none to name`,
        s.ln
      );
    if (ctx.ir.space[`${axis}Axis`])
      throw new CompileError(
        `the ${axis} axis has two titles, ${axis}label: and ${axis}: [...] { name }. Keep one`,
        s.ln
      );
    ctx.ir.space[`${axis}Axis`] = { name: v.v.trim() };
    if (!isNumberline) ctx.ir.space.chart = true;
  }
  ctx.zoom = { x: xLive, y: Boolean(yLive) };
  ctx.run(s.children, cScope);
  ctx.domain?.close(s, ctx);
  const viewOf = (list: Extract<Expr, { k: 'list' }>, axis: string) => {
    if (list.items.length !== 2) throw new CompileError(`${axis}: needs [min, max]`, s.ln);
    const view = list.items.map((e) => asIR(ctx.lowerR(e, cScope, s.ln))) as [ExprIR, ExprIR];
    const init: Record<string, Value> = {};
    for (const [k, d] of Object.entries(ctx.ir.state)) init[k] = (d as { init: Value }).init;
    let at: [number, number];
    try {
      at = view.map((e) => evalExpr(e, init as never)) as [number, number];
    } catch {
      throw new CompileError(
        `${axis}: has to work from the starting state alone; zoom with a param, not a circuit reading`,
        s.ln
      );
    }
    if (!(typeof at[0] === 'number' && typeof at[1] === 'number' && at[1] > at[0]))
      throw new CompileError(`${axis}: starts out empty; max has to be bigger than min`, s.ln);
    return { view, at };
  };
  if (xLive) {
    const { view, at } = viewOf(xV, 'x');
    ctx.ir.space.xView = view;
    ctx.ir.space.xDomain = at;
  }
  if (yLive && yV && typeof yV !== 'boolean' && yV.k === 'list') {
    const { view, at } = viewOf(yV, 'y');
    ctx.ir.space.yView = view;
    ctx.ir.space.yDomain = at;
  }
  // the camera usually spins on a param declared inside the scene, so it
  // can only be lowered once the children have registered their state
  if (camRaw && camRaw !== true && camRaw.k === 'list') {
    ctx.ir.space.camera = [
      ctx.lowerR(camRaw.items[0], cScope, s.ln),
      ctx.lowerR(camRaw.items[1], cScope, s.ln),
    ];
  }
}

export const SPACE_PROPS = new Set([
  'x',
  'y',
  'z',
  'camera',
  'grid',
  'axes',
  'aspect',
  'alt',
  'probe',
  'height',
  'carriers',
  'unit',
  'lines',
  'mu',
  'xlabel',
  'ylabel',
]);

export function isSceneType(word: string): boolean {
  return (SPACES as readonly string[]).includes(word) || DIAGRAMS[word] !== undefined;
}

export function parseScene(p: ParserCtx, ln: number): Stmt {
  p.eat('IDENT', 'scene');
  if (p.check('STR'))
    throw new CompileError(
      'a scene has no title. It starts with its type: scene plane { ... }, scene flow { ... }',
      ln
    );
  const typeTok = p.peek();
  const spaceType = p.eatIdent();
  if (!isSceneType(spaceType))
    throw new CompileError(
      `"${spaceType}" isn't a scene type. The word after scene is the type, not a name: scene plane, numberline, space3, circuit, magnet, flow or timeline`,
      typeTok.line,
      typeTok.col
    );
  p.eat('LC');
  p.skipNL();
  const props: PropMap = new Map();
  const children: Stmt[] = [];
  const diagram = DIAGRAMS[spaceType];
  while (!p.check('RC') && !p.check('EOF')) {
    const probeObject = p.at('probe') && p.tokens[p.pos + 1]?.type === 'IDENT';
    const word = p.peek().raw;
    const isProp = SPACE_PROPS.has(word) || (diagram?.props.includes(word) ?? false);
    if (p.check('IDENT') && isProp && !probeObject) {
      const key = p.eatIdent();
      if (p.check('COLON')) {
        p.pos++;
        props.set(key, p.parseExpr());
        if ((key === 'x' || key === 'y') && p.check('LC')) props.set(`${key}.axis`, p.parseExpr());
      } else {
        props.set(key, true);
      }
      if (p.check('COMMA'))
        throw new CompileError(
          `scene settings go one per line, with no commas: ${key} on one line, the next setting on the next`,
          p.peek().line
        );
      p.endStmt();
    } else {
      const s = diagram ? diagram.parse(p) : p.parseStmt();
      if (s) children.push(s);
      p.skipNL();
    }
  }
  p.eat('RC');
  return { k: 'scene', spaceType, props, children, ln };
}
