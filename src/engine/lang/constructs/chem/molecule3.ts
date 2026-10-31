import { CompileError } from '../../errors';
import type { CompileScope } from '../../emit/helpers';
import type { EmitCtx } from '../../emit/ctx';
import type { Stmt } from '../../ast';
import { cNum, evalId } from '../../emit/helpers';
import { SmilesError } from '@/engine/chem/smiles';
import { functionalGroups } from '@/engine/chem/groups';
import { layout3d, Layout3Error, type V3 } from '@/engine/chem/layout3d';

const BALL_SCALE = 0.9;
const DOUBLE = 0.1;
const TRIPLE = 0.17;
const BOND_INK = 'var(--color-neutral-500)';

const ELEMENT_COLOR: Record<string, string> = {
  H: 'var(--color-neutral-100)',
  C: 'var(--color-neutral-700)',
  N: 'primary',
  O: 'danger',
  F: 'success',
  Cl: 'success',
  S: 'warning',
  Br: 'voltage',
  I: 'accent',
};

const round = (n: number) => Math.round(n * 1e6) / 1e6;
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const len = (a: V3) => Math.hypot(a[0], a[1], a[2]);
const scale = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k];
const unit = (a: V3): V3 => scale(a, 1 / (len(a) || 1));
const cross = (a: V3, b: V3): V3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];

export function emitMolecule3(
  s: Extract<Stmt, { k: 'molecule' }>,
  smiles: string,
  at: V3,
  size: number,
  labels: boolean,
  common: any,
  cScope: CompileScope,
  ctx: EmitCtx
): void {
  const id = evalId(s.id, cScope, s.ln);
  let lay;
  try {
    lay = layout3d(smiles);
  } catch (e) {
    if (e instanceof SmilesError)
      throw new CompileError(
        `molecule "${smiles}": ${e.message} (SMILES column ${e.column + 1})`,
        s.ln,
        s.smilesCol - 1 + e.column
      );
    if (e instanceof Layout3Error)
      throw new CompileError(`molecule "${smiles}": ${e.message}`, s.ln, s.smilesCol - 1);
    throw e;
  }

  const count: Record<string, number> = {};
  const names = lay.atoms.map((a, i) => {
    if (i >= lay.heavy) return `H${i - lay.heavy + 1}`;
    const el = a.el === '*' ? 'R' : a.el;
    count[el] = (count[el] ?? 0) + 1;
    return `${el}${count[el]}`;
  });
  const pos = lay.atoms.map(
    (a): V3 => [round(at[0] + a.x * size), round(at[1] + a.y * size), round(at[2] + a.z * size)]
  );
  const radii = lay.atoms.map((a) => round(a.radius * BALL_SCALE * size));

  const groupsOf = new Map<string, string[]>();
  const heavyOf = (i: number) => (i < lay.heavy ? i : (lay.atoms[i].of as number));
  const bondName = (b: { a: number; b: number }) => `${names[b.a]}_${names[b.b]}`;
  for (const [g, members] of Object.entries(functionalGroups(lay.molecule))) {
    const set = new Set(members);
    const parts: string[] = [];
    lay.atoms.forEach((_, i) => {
      if (set.has(heavyOf(i))) parts.push(names[i]);
    });
    lay.bonds.forEach((b) => {
      if (set.has(heavyOf(b.a)) && set.has(heavyOf(b.b))) parts.push(bondName(b));
    });
    groupsOf.set(g, parts);
  }
  const named = (part: string) =>
    [...groupsOf.entries()].filter(([, m]) => m.includes(part)).map(([g]) => `${id}_${g}`);

  const neighbours = lay.atoms.map(() => [] as number[]);
  lay.bonds.forEach((b) => {
    neighbours[b.a].push(b.b);
    neighbours[b.b].push(b.a);
  });

  const out: any[] = [];
  const base = (part: string, extra: string[]) => ({
    ...common,
    group: [id, ...extra, ...named(part)],
    id: `${id}_${part}`,
  });

  lay.bonds.forEach((b) => {
    const name = bondName(b);
    const pa = pos[b.a];
    const pb = pos[b.b];
    const axis = unit(sub(pb, pa));
    const order = b.aromatic && b.order === 1 ? 1 : Math.round(b.order);
    const strands =
      order === 3 ? [-TRIPLE, 0, TRIPLE] : order === 2 ? [-DOUBLE / 2, DOUBLE / 2] : [0];
    let side: V3 | undefined;
    if (strands.length > 1) {
      const other = [...neighbours[b.a], ...neighbours[b.b]].find((n) => n !== b.a && n !== b.b);
      let w: V3 = other === undefined ? [0, 0, 0] : sub(pos[other], pa);
      w = sub(w, scale(axis, dot(w, axis)));
      if (len(w) < 1e-6) {
        const least = [0, 1, 2].sort((i, j) => Math.abs(axis[i]) - Math.abs(axis[j]))[0];
        const probe: V3 = [0, 0, 0];
        probe[least] = 1;
        w = cross(axis, probe);
      }
      side = unit(w);
    }
    strands.forEach((o, k) => {
      const shift = side ? scale(side, o * size) : ([0, 0, 0] as V3);
      const start = Math.sqrt(Math.max(radii[b.a] ** 2 - (o * size) ** 2, 0));
      const end = Math.sqrt(Math.max(radii[b.b] ** 2 - (o * size) ** 2, 0));
      const from = pa.map((v, i) => round(v + shift[i] + axis[i] * start));
      const to = pb.map((v, i) => round(v + shift[i] - axis[i] * end));
      out.push({
        ...base(name, [`${id}_${name}`]),
        id: `${id}_${name}.${k + 1}`,
        type: 'segment3',
        x1: from[0],
        y1: from[1],
        z1: from[2],
        x2: to[0],
        y2: to[1],
        z2: to[2],
        color: common.color !== undefined ? common.color : BOND_INK,
        strokeWidth: common.strokeWidth ?? (strands.length > 1 ? 2.2 : 3),
      });
    });
  });

  lay.atoms.forEach((a, i) => {
    const el = a.el === '*' ? 'R' : a.el;
    out.push({
      ...base(names[i], []),
      type: 'ball3',
      x: pos[i][0],
      y: pos[i][1],
      z: pos[i][2],
      r: radii[i],
      color: common.color !== undefined ? common.color : (ELEMENT_COLOR[el] ?? 'neutral'),
      ...(labels ? { text: el } : {}),
      ...(el === 'H' && common.color === undefined ? { light: true } : {}),
    });
    ctx.atoms3.set(`${id}_${names[i]}`, pos[i]);
  });

  ctx.groups.set(id, s.ln);
  lay.bonds.forEach((b) => ctx.groups.set(`${id}_${bondName(b)}`, s.ln));
  for (const g of groupsOf.keys()) ctx.groups.set(`${id}_${g}`, s.ln);
  ctx.molecules.set(id, lay.molecule);
  ctx.ir.objects.push(...out);
}

export function atPosition3(atV: any, cScope: CompileScope, ln: number): V3 {
  if (atV === undefined || atV === true) return [0, 0, 0];
  if (atV.k !== 'tuple' || atV.items.length !== 3)
    throw new CompileError('molecule at: takes (x, y, z) in a space3 scene', ln);
  return [
    cNum(atV.items[0], cScope, ln),
    cNum(atV.items[1], cScope, ln),
    cNum(atV.items[2], cScope, ln),
  ];
}
