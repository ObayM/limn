import type { PropMap, Stmt } from '../../ast';
import { CompileError } from '../../errors';
import { asIR, cNum, evalFstr, evalId, foldIR, known } from '../../emit/helpers';
import type { CompileScope } from '../../emit/helpers';
import type { EmitCtx } from '../../emit/ctx';
import type { ParserCtx } from '../../parse/ctx';
import type { ExprIR, NumExpr } from '@/engine/expr';
import {
  configParts,
  configText,
  defaultShow,
  shellTermText,
  diagram,
  moment,
  ARROW,
  OrbitalError,
  parsePattern,
  parseSpecies,
  shellOf,
  unpaired,
  configOf,
} from '@/engine/chem/orbitals';
import type { Electron, Species } from '@/engine/chem/orbitals';

const INK = 'var(--color-neutral-800)';
const BOX = 'var(--color-neutral-500)';
const BOX_WIDTH = 1.4;
const ARROW_WIDTH = 1.8;
const ARROW_DROP = 0.5;

const num = (v: number): ExprIR => ({ k: 'num', v });
const bin = (op: '+' | '-' | '*', l: ExprIR, r: ExprIR): ExprIR => ({ k: 'bin', op, l, r });
const clamp01 = (e: ExprIR): ExprIR => ({ k: 'call', fn: 'clamp', args: [e, num(0), num(1)] });
const call = (fn: string, ...args: ExprIR[]): ExprIR => ({ k: 'call', fn, args });
const round = (v: number) => Math.round(v * 1e6) / 1e6;
const total = (terms: (number | ExprIR)[]): ExprIR =>
  asIR(foldIR(terms.reduce<ExprIR>((t, x) => bin('+', t, asIR(x)), num(0))));
const whole = (e: ExprIR): ExprIR => asIR(foldIR(call('round', e)));

const constant = (n: NumExpr): number | null => {
  if (typeof n === 'number') return n;
  return n.k === 'num' ? n.v : null;
};

const switchedOff = (props: PropMap, key: string) => {
  const v = props.get(key);
  return v !== undefined && v !== true && v.k === 'bool' && !v.v;
};

export function emitOrbitals(
  s: Extract<Stmt, { k: 'orbitals' }>,
  cScope: CompileScope,
  ctx: EmitCtx
): void {
  const coreOff = switchedOff(s.props, 'core');
  const labelsOff = switchedOff(s.props, 'labels');
  known('orbitals', s.props, s.ln);
  ctx.fits('orbitals', s.props, s.ln);
  const id = evalId(s.id, cScope, s.ln);
  if (ctx.groups.has(id))
    throw new CompileError(`"${id}" is already used by another object or group`, s.ln);
  if (ctx.ir.space.aspect !== 'equal')
    throw new CompileError(
      'orbitals needs aspect: equal on its scene, or its boxes come out as rectangles',
      s.ln
    );
  if (s.species.k !== 'str')
    throw new CompileError('orbitals takes its species as a quoted string, like "Fe2+"', s.ln);
  const text = s.species.fstr ? evalFstr(s.species.v, cScope) : s.species.v;

  let species: Species;
  try {
    species = parseSpecies(text);
  } catch (e) {
    if (e instanceof OrbitalError)
      throw new CompileError(`orbitals "${text}": ${e.message}`, s.ln, s.speciesCol - 1 + e.column);
    throw e;
  }

  const atV = s.props.get('at');
  let ax = 0;
  let ay = 0;
  if (atV !== undefined && atV !== true) {
    if (atV.k !== 'tuple' || atV.items.length !== 2)
      throw new CompileError('orbitals at: takes (x, y)', s.ln);
    ax = cNum(atV.items[0], cScope, s.ln);
    ay = cNum(atV.items[1], cScope, s.ln);
  }
  const sizeV = s.props.get('size');
  const size = sizeV !== undefined && sizeV !== true ? cNum(sizeV, cScope, s.ln) : 1;
  if (!(size > 0)) throw new CompileError('orbitals size: must be above zero', s.ln);

  const str = (key: string): string | undefined => {
    const v = s.props.get(key);
    if (v === undefined) return undefined;
    if (v === true || v.k !== 'str')
      throw new CompileError(`orbitals ${key}: takes a quoted string`, s.ln);
    return v.v;
  };

  let pattern: ReturnType<typeof parsePattern> | null = null;
  const boxesText = str('boxes');
  if (boxesText !== undefined) {
    try {
      pattern = parsePattern(boxesText);
    } catch (e) {
      if (e instanceof OrbitalError) throw new CompileError(e.message, s.ln);
      throw e;
    }
  }

  const showText = str('shells');
  let show: string[];
  if (showText !== undefined) {
    show = showText.split(/\s+/).filter(Boolean);
    if (!show.length) throw new CompileError('orbitals shells: names at least one subshell', s.ln);
    for (const n of show) {
      if (!shellOf(n))
        throw new CompileError(`orbitals shells: "${n}" is not a subshell (1s, 2p, 3d ...)`, s.ln);
      if (show.indexOf(n) !== show.lastIndexOf(n))
        throw new CompileError(`orbitals shells: ${n} is written twice`, s.ln);
    }
    for (const n of pattern?.keys() ?? [])
      if (!show.includes(n))
        throw new CompileError(`orbitals boxes: ${n} is not in shells: "${showText}"`, s.ln);
  } else if (pattern) show = [...pattern.keys()];
  else show = defaultShow(species, configOf(species));

  const fillV = s.props.get('fill');
  const removeV = s.props.get('remove');
  if (pattern && (fillV !== undefined || removeV !== undefined))
    throw new CompileError(
      'orbitals boxes draws a fixed pattern, it cannot take fill or remove',
      s.ln
    );
  const lowerCount = (v: typeof fillV, key: string): NumExpr | undefined => {
    if (v === undefined) return undefined;
    if (v === true) throw new CompileError(`orbitals ${key}: needs a value`, s.ln);
    return ctx.lowerR(v, cScope, s.ln);
  };
  const fill = lowerCount(fillV, 'fill');
  const remove = lowerCount(removeV, 'remove');
  const fillK = fill === undefined ? Infinity : constant(fill);
  const removeK = remove === undefined ? 0 : constant(remove);

  const d = diagram(species, show, pattern, !coreOff);
  const counted = fill !== undefined || remove !== undefined;

  const common: any = {};
  ctx.applyCommon(common, s.props, cScope, s.ln);
  const stroke = common.color;
  common.color ??= INK;

  const gap = 0.5 * size;
  const coreText = d.core ? `[${d.core}]` : null;
  const coreW = coreText ? (coreText.length * 0.3 + 0.3) * size : 0;
  const width =
    d.shells.reduce((t, sh) => t + sh.shell.size * size, 0) + gap * (d.shells.length - 1);
  const top = ay - size / 2;
  let cursor = ax - (width + coreW) / 2 + coreW;

  const present = (e: Electron): number | ExprIR => {
    const a: (number | ExprIR)[] = [];
    if (fill !== undefined)
      a.push(fillK === null ? clamp01(bin('-', asIR(fill), num(e.fill))) : +(fillK > e.fill));
    if (remove !== undefined)
      a.push(
        removeK === null ? clamp01(bin('-', num(e.ion + 1), asIR(remove))) : +(removeK <= e.ion)
      );
    if (a.includes(0)) return 0;
    const live = a.filter((v): v is ExprIR => typeof v !== 'number');
    return live.length ? live.reduce((l, r) => bin('*', l, r)) : 1;
  };

  const counts = new Map<string, ExprIR>();
  const boxes: ExprIR[] = [];

  const out: any[] = [];
  const registered = new Set<string>();
  const addGroup = (name: string) => {
    if (registered.has(name)) return;
    registered.add(name);
    ctx.groups.set(name, s.ln);
  };

  for (const sh of d.shells) {
    const name = sh.shell.name;
    const shellGroup = `${id}_${name}`;
    addGroup(shellGroup);
    const x0 = cursor;
    sh.cells.forEach((cell, i) => {
      const boxGroup = `${id}_${name}_${i + 1}`;
      const own = [shellGroup, boxGroup];
      if (cell === '1' || cell === 'd') own.push(`${id}_unpaired`);
      own.forEach(addGroup);
      const group = [id, ...own];
      const bx = round(x0 + i * size);
      const byTop = round(top);
      out.push({
        ...common,
        color: stroke ?? BOX,
        group,
        id: `${boxGroup}_b`,
        type: 'rect',
        x: bx,
        y: byTop,
        w: size,
        h: size,
        opacity: 0,
        strokeWidth: common.strokeWidth ?? BOX_WIDTH,
      });
      const mine = sh.electrons.filter((e) => e.box === i);
      const upE = mine.find((e) => e.up);
      const downE = mine.find((e) => !e.up);
      if (counted) {
        const u = asIR(upE ? present(upE) : 0);
        const dn = asIR(downE ? present(downE) : 0);
        boxes.push(bin('-', bin('+', u, dn), bin('*', num(2), bin('*', u, dn))));
      }
      const lift = (v: number) => round(top + v * size);
      const arrow = (e: Electron, x: NumExpr) => {
        const a = present(e);
        if (a === 0) return;
        const from = e.up ? lift(ARROW.tail) : lift(ARROW.head);
        const to = e.up ? lift(ARROW.head) : lift(ARROW.tail);
        const o: any = {
          ...common,
          group,
          id: `${boxGroup}_${e.up ? 'u' : 'd'}`,
          type: 'vector',
          x1: x,
          y1: from,
          x2: x,
          y2: to,
          strokeWidth: common.strokeWidth ?? ARROW_WIDTH,
        };
        if (a !== 1) {
          o.alpha = a;
          o.drop = round(ARROW_DROP * size);
        }
        out.push(o);
      };
      if (upE) {
        const dp = downE ? present(downE) : 0;
        const at = (frac: number) => round(bx + frac * size);
        const x: NumExpr =
          typeof dp === 'number'
            ? at(dp ? ARROW.left : ARROW.middle)
            : bin(
                '+',
                num(at(ARROW.middle)),
                bin('*', num(round((ARROW.left - ARROW.middle) * size)), dp)
              );
        arrow(upE, x);
      }
      if (downE) {
        arrow(downE, round(bx + (upE ? ARROW.right : ARROW.middle) * size));
      }
    });

    if (counted) counts.set(name, whole(total(sh.electrons.map(present))));
    if (!labelsOff) {
      const live = counts.get(name);
      const count = live ? constant(live) : sh.electrons.length;
      out.push({
        ...common,
        group: [id, shellGroup],
        id: `${shellGroup}_lbl`,
        type: 'label',
        x: round(x0 + (sh.shell.size * size) / 2),
        y: round(top - 0.42 * size),
        text:
          live && count === null
            ? { parts: [`\\mathrm{${name}^{`, live, '}}'] }
            : `\\mathrm{${name}^{${count}}}`,
        tex: true,
        anchor: 'middle',
      });
    }
    cursor = x0 + sh.shell.size * size + gap;
  }

  if (coreText) {
    addGroup(`${id}_core`);
    out.push({
      ...common,
      group: [id, `${id}_core`],
      id: `${id}_core_lbl`,
      type: 'label',
      x: round(ax - (width + coreW) / 2 + coreW - 0.3 * size),
      y: round(ay),
      text: `\\mathrm{${coreText}}`,
      tex: true,
      anchor: 'end',
    });
  }

  if (counted) {
    const drawn = new Set(d.shells.map((sh) => sh.shell.name));
    const cfg = configOf(species);
    const rest = Object.keys(cfg)
      .filter((name) => !drawn.has(name))
      .reduce((t, name) => {
        const k = shellOf(name)!.size;
        return t + (cfg[name] <= k ? cfg[name] : 2 * k - cfg[name]);
      }, 0);
    const n = whole(total([...boxes, rest]));
    const def = (name: string, e: ExprIR) => {
      if (name in ctx.ir.state || name in ctx.defs || name in cScope)
        throw new CompileError(`"${name}" is already used, and orbitals ${id} needs it`, s.ln);
      ctx.defs[name] = asIR(foldIR(e));
    };
    counts.forEach((e, name) => def(`n_${id}_${name}`, e));
    def(`unpaired_${id}`, n);
    def(`moment_${id}`, call('sqrt', bin('*', n, bin('+', n, num(2)))));
  }

  ctx.groups.set(id, s.ln);
  ctx.orbitals.set(id, species);
  ctx.ir.objects.push(...out);
}

export function parseOrbitals(p: ParserCtx, ln: number): Stmt {
  p.eat('IDENT', 'orbitals');
  const id = p.parseId();
  p.eat('ASSIGN');
  const speciesCol = p.tokens[p.pos].col;
  const species = p.parseExpr();
  const props = p.parsePropsBlock();
  p.endStmt();
  return { k: 'orbitals', id, species, speciesCol, props, ln };
}

const hole = (e: string) => `\${${e}}`;

export function fillOrbitals(raw: string, tex: boolean, ctx: EmitCtx, ln: number): string {
  return raw.replace(/\{(config|unpaired|moment)\((\w+)\)\}/g, (_, fn: string, id: string) => {
    const sp = ctx.orbitals.get(id);
    if (!sp) throw new CompileError(`${fn}(${id}): no orbitals "${id}" declared above this`, ln);
    const def = (name: string) => ctx.defs[`${name}_${id}`];
    if (fn === 'unpaired') {
      const n = def('unpaired');
      if (!n) return String(unpaired(sp));
      return n.k === 'num' ? String(n.v) : hole(`unpaired_${id}`);
    }
    if (fn === 'moment') {
      const m = def('moment');
      if (!m) return moment(sp);
      return m.k === 'num' ? m.v.toFixed(2) : hole(`fixed(moment_${id}, 2)`);
    }
    const { core, shells } = configParts(sp);
    const counts = shells.map((sh) => ctx.defs[`n_${id}_${sh.name}`]);
    if (!counts.some(Boolean)) return configText(sp, tex);
    const apart = core ? 1 : 0;
    const live = counts.some((c) => c && c.k !== 'num');
    const terms = shells.map((sh, i) => {
      const c = counts[i];
      const n = !c ? sh.count : c.k === 'num' ? c.v : null;
      if (n !== null && !live) return shellTermText(n, sh.index, tex, !!apart);
      const count = n !== null ? String(n) : `n_${id}_${sh.name}`;
      return hole(`shellterm(${count}, ${sh.index}, ${tex ? 1 : 0}, ${apart})`);
    });
    const head = core ? `[${core}]` : '';
    return tex ? `\\mathrm{${head}${terms.join('')}}` : head + terms.join('');
  });
}
