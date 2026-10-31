import { parseSmiles, components, implicitHydrogens, type Molecule } from './smiles';
import { foldHydrogens, aromatize, canonicalSmiles } from './canon';

export type Lang = 'en' | 'ar';

interface SubName {
  en: string;
  ar: string;
  alpha: string;
  fused: boolean;
}

const SUBS: Record<string, SubName> = {
  fluoro: { en: 'fluoro', ar: 'فلورو', alpha: 'fluoro', fused: true },
  chloro: { en: 'chloro', ar: 'كلورو', alpha: 'chloro', fused: true },
  bromo: { en: 'bromo', ar: 'برومو', alpha: 'bromo', fused: true },
  iodo: { en: 'iodo', ar: 'يودو', alpha: 'iodo', fused: true },
  nitro: { en: 'nitro', ar: 'نيترو', alpha: 'nitro', fused: true },
  hydroxy: { en: 'hydroxy', ar: 'هيدروكسي', alpha: 'hydroxy', fused: false },
  methyl: { en: 'methyl', ar: 'ميثيل', alpha: 'methyl', fused: false },
  ethyl: { en: 'ethyl', ar: 'إيثيل', alpha: 'ethyl', fused: false },
  propyl: { en: 'propyl', ar: 'بروبيل', alpha: 'propyl', fused: false },
  isopropyl: { en: 'isopropyl', ar: 'أيزوبروبيل', alpha: 'isopropyl', fused: false },
  butyl: { en: 'butyl', ar: 'بيوتيل', alpha: 'butyl', fused: false },
  isobutyl: { en: 'isobutyl', ar: 'أيزوبيوتيل', alpha: 'isobutyl', fused: false },
  secbutyl: { en: 'sec-butyl', ar: 'ثانوي بيوتيل', alpha: 'butyl', fused: false },
  tertbutyl: { en: 'tert-butyl', ar: 'ثالثي بيوتيل', alpha: 'butyl', fused: false },
  pentyl: { en: 'pentyl', ar: 'بنتيل', alpha: 'pentyl', fused: false },
  hexyl: { en: 'hexyl', ar: 'هكسيل', alpha: 'hexyl', fused: false },
  phenyl: { en: 'phenyl', ar: 'فينيل', alpha: 'phenyl', fused: false },
};

const HALOGEN: Record<string, string> = { F: 'fluoro', Cl: 'chloro', Br: 'bromo', I: 'iodo' };

const FRAGMENTS = new Map<string, string>(
  [
    ['*C', 'methyl'],
    ['*CC', 'ethyl'],
    ['*CCC', 'propyl'],
    ['*C(C)C', 'isopropyl'],
    ['*CCCC', 'butyl'],
    ['*CC(C)C', 'isobutyl'],
    ['*C(C)CC', 'secbutyl'],
    ['*C(C)(C)C', 'tertbutyl'],
    ['*CCCCC', 'pentyl'],
    ['*CCCCCC', 'hexyl'],
    ['*c1ccccc1', 'phenyl'],
  ].map(([smiles, key]) => [canonicalSmiles(smiles), key])
);

const STEM_EN = ['', 'meth', 'eth', 'prop', 'but', 'pent', 'hex', 'hept', 'oct', 'non', 'dec'];
const STEM_AR = ['', 'ميث', 'إيث', 'بروب', 'بيوت', 'بنت', 'هكس', 'هبت', 'أوكت', 'نون', 'ديك'];
const MULT_EN = ['', '', 'di', 'tri', 'tetra', 'penta', 'hexa'];
const MULT_AR = ['', '', 'ثنائي', 'ثلاثي', 'رباعي', 'خماسي', 'سداسي'];
const CATION: Record<string, { en: string; ar: string }> = {
  Na: { en: 'sodium', ar: 'الصوديوم' },
  K: { en: 'potassium', ar: 'البوتاسيوم' },
};

interface Nb {
  to: number;
  order: number;
}

function adjacency(mol: Molecule): Nb[][] {
  const out: Nb[][] = mol.atoms.map(() => []);
  for (const b of mol.bonds) {
    out[b.a].push({ to: b.b, order: b.order });
    out[b.b].push({ to: b.a, order: b.order });
  }
  return out;
}

function ringAtoms(mol: Molecule, nb: Nb[][]): Set<number> {
  const inRing = new Set<number>();
  mol.bonds.forEach((b) => {
    const seen = new Set([b.a]);
    const queue = [b.a];
    let closes = false;
    for (let k = 0; k < queue.length && !closes; k++)
      for (const e of nb[queue[k]]) {
        if ((queue[k] === b.a && e.to === b.b) || seen.has(e.to)) continue;
        if (e.to === b.b) {
          closes = true;
          break;
        }
        seen.add(e.to);
        queue.push(e.to);
      }
    if (closes) {
      inRing.add(b.a);
      inRing.add(b.b);
    }
  });
  return inRing;
}

interface Sub {
  key: string;
  at: number;
}

interface Context {
  mol: Molecule;
  nb: Nb[][];
  ring: Set<number>;
  cation: { en: string; ar: string } | null;
}

const isC = (c: Context, i: number) => c.mol.atoms[i].el === 'C';

function oxygenNeighbors(c: Context, i: number) {
  return c.nb[i].filter((e) => c.mol.atoms[e.to].el === 'O');
}

function carboxyl(c: Context, i: number): { kind: 'acid' | 'ester'; alkyl: number | null } | null {
  if (!isC(c, i) || (c.ring.has(i) && c.mol.atoms[i].aromatic)) return null;
  const os = oxygenNeighbors(c, i);
  const dbl = os.filter((e) => e.order === 2 && c.nb[e.to].length === 1);
  const single = os.filter((e) => e.order === 1);
  if (dbl.length !== 1 || single.length !== 1) return null;
  const o = single[0].to;
  const a = c.mol.atoms[o];
  if (a.h === 1 && c.nb[o].length === 1) return { kind: 'acid', alkyl: null };
  if (c.nb[o].length === 2) {
    const other = c.nb[o].find((e) => e.to !== i)!.to;
    return { kind: 'ester', alkyl: other };
  }
  return null;
}

function substituentOf(c: Context, from: number, x: number, skeleton: Set<number>): string | null {
  const atom = c.mol.atoms[x];
  const link = c.nb[from].find((e) => e.to === x)!;
  if (HALOGEN[atom.el] && c.nb[x].length === 1) return HALOGEN[atom.el];
  if (atom.el === 'O') {
    if (link.order === 1 && c.nb[x].length === 1 && atom.h === 1 && atom.charge === 0)
      return 'hydroxy';
    return null;
  }
  if (atom.el === 'N') {
    const os = c.nb[x].filter((e) => c.mol.atoms[e.to].el === 'O');
    if (atom.charge === 1 && c.nb[x].length === 3 && os.length === 2 && link.order === 1) {
      const charges = os.map((e) => c.mol.atoms[e.to].charge).sort();
      if (charges[0] === -1 && charges[1] === 0) return 'nitro';
    }
    return null;
  }
  if (atom.el !== 'C' || link.order !== 1) return null;
  const members = [x];
  for (let k = 0; k < members.length; k++)
    for (const e of c.nb[members[k]]) {
      if (e.to === from) continue;
      if (skeleton.has(e.to)) return null;
      if (!members.includes(e.to)) members.push(e.to);
    }
  const local = new Map(members.map((m, k) => [m, k + 1]));
  const atoms = [
    { el: '*', charge: 0, h: 0, aromatic: false, bracket: false, col: 0 },
    ...members.map((m) => ({ ...c.mol.atoms[m] })),
  ];
  const bonds = [
    { a: 0, b: 1, order: 1, aromatic: false },
    ...c.mol.bonds
      .filter((b) => local.has(b.a) && local.has(b.b))
      .map((b) => ({ ...b, a: local.get(b.a)!, b: local.get(b.b)! })),
  ];
  return FRAGMENTS.get(canonicalSmiles({ atoms, bonds })) ?? null;
}

interface Key {
  principal: number[];
  unsat: number[];
  sum: number;
  alpha: number[];
}

function compareList(a: number[], b: number[]) {
  for (let i = 0; i < Math.min(a.length, b.length); i++) if (a[i] !== b[i]) return a[i] - b[i];
  return a.length - b.length;
}

function compareKey(a: Key, b: Key) {
  return (
    compareList(a.principal, b.principal) ||
    compareList(a.unsat, b.unsat) ||
    a.sum - b.sum ||
    compareList(a.alpha, b.alpha)
  );
}

function makeKey(principal: number[], unsat: number[], subs: { key: string; loc: number }[]): Key {
  return {
    principal,
    unsat,
    sum: subs.reduce((t, s) => t + s.loc, 0),
    alpha: [...subs]
      .sort((p, q) => SUBS[p.key].alpha.localeCompare(SUBS[q.key].alpha) || p.loc - q.loc)
      .map((s) => s.loc),
  };
}

type Principal = 'none' | 'acid' | 'ester' | 'ol';

interface Parent {
  shape: 'chain' | 'ring' | 'benzene';
  n: number;
  unsat: 'ene' | 'yne' | null;
  unsatLocs: number[];
  principal: Principal;
  principalLocs: number[];
  ols: number[];
  subs: { key: string; loc: number }[];
  alkyl: { en: string; ar: string } | null;
}

function pathsBetweenLeaves(nodes: number[], adj: Map<number, number[]>): number[][] {
  if (nodes.length === 1) return [[nodes[0]]];
  const leaves = nodes.filter((x) => adj.get(x)!.length <= 1);
  const out: number[][] = [];
  for (const s of leaves) {
    const prev = new Map<number, number>([[s, -1]]);
    const queue = [s];
    for (let k = 0; k < queue.length; k++)
      for (const y of adj.get(queue[k])!)
        if (!prev.has(y)) {
          prev.set(y, queue[k]);
          queue.push(y);
        }
    for (const t of leaves) {
      if (t <= s) continue;
      const path: number[] = [];
      for (let x = t; x !== -1; x = prev.get(x)!) path.push(x);
      out.push(path.reverse());
    }
  }
  return out;
}

function alkylName(c: Context, root: number, from: number): { en: string; ar: string } | null {
  const key = substituentOf(c, from, root, new Set([from]));
  if (!key) return null;
  return { en: SUBS[key].en, ar: SUBS[key].ar };
}

function chainParent(c: Context): Parent | null {
  const { mol, nb } = c;
  const carbons = mol.atoms.map((_, i) => i).filter((i) => isC(c, i) && !c.ring.has(i));
  const carboxyls = carbons.map((i) => ({ i, x: carboxyl(c, i) })).filter((r) => r.x);
  if (carboxyls.length > 1) return null;
  const head = carboxyls[0] ?? null;
  const principal: Principal = head ? (c.cation ? 'ester' : head.x!.kind) : 'none';

  let nodes = carbons;
  if (head) {
    const comp = [head.i];
    for (let k = 0; k < comp.length; k++)
      for (const e of nb[comp[k]])
        if (carbons.includes(e.to) && !comp.includes(e.to)) comp.push(e.to);
    nodes = comp;
    if (carbons.some((x) => !comp.includes(x) && x !== head.x!.alkyl)) {
      const stray = carbons.filter((x) => !comp.includes(x));
      const alkylSide = new Set<number>();
      if (head.x!.alkyl !== null && carbons.includes(head.x!.alkyl)) {
        const q = [head.x!.alkyl];
        for (let k = 0; k < q.length; k++)
          for (const e of nb[q[k]]) if (carbons.includes(e.to) && !q.includes(e.to)) q.push(e.to);
        q.forEach((x) => alkylSide.add(x));
      }
      if (stray.some((x) => !alkylSide.has(x))) return null;
    }
  } else if (carbons.length > 0) {
    const comp = [carbons[0]];
    for (let k = 0; k < comp.length; k++)
      for (const e of nb[comp[k]])
        if (carbons.includes(e.to) && !comp.includes(e.to)) comp.push(e.to);
    if (comp.length !== carbons.length) return null;
    nodes = comp;
  }
  if (nodes.length === 0) return null;

  const adj = new Map(
    nodes.map((x) => [x, nb[x].filter((e) => nodes.includes(e.to)).map((e) => e.to)])
  );
  const multiple = mol.bonds.filter(
    (b) => b.order > 1 && isC(c, b.a) && isC(c, b.b) && !c.ring.has(b.a) && !c.ring.has(b.b)
  );
  const doubles = multiple.filter((b) => b.order === 2).length;
  const triples = multiple.filter((b) => b.order === 3).length;
  if (multiple.length > 1) return null;
  const unsat = doubles ? 'ene' : triples ? 'yne' : null;
  if (unsat && principal !== 'none') return null;

  let paths = pathsBetweenLeaves(nodes, adj);
  if (head) paths = paths.filter((p) => p[0] === head.i || p[p.length - 1] === head.i);
  if (head && nodes.length === 1) paths = [[head.i]];

  const skeletonOf = (p: number[]) => new Set(p);
  interface Cand {
    path: number[];
    subs: { key: string; at: number }[];
    ols: number[];
  }
  const cands: Cand[] = [];
  for (const base of paths) {
    const orientations = head
      ? [base[0] === head.i ? base : [...base].reverse()]
      : [base, [...base].reverse()];
    for (const path of orientations) {
      const skeleton = skeletonOf(path);
      if (multiple.some((b) => !skeleton.has(b.a) || !skeleton.has(b.b))) continue;
      if (
        multiple.some((b) => {
          const i = path.indexOf(b.a);
          return path[i + 1] !== b.b && path[i - 1] !== b.b;
        })
      )
        continue;
      let bad = false;
      const subs: { key: string; at: number }[] = [];
      const ols: number[] = [];
      for (const a of path) {
        for (const e of nb[a]) {
          if (skeleton.has(e.to)) continue;
          if (head && a === head.i && c.mol.atoms[e.to].el === 'O') continue;
          const atom = mol.atoms[e.to];
          if (
            principal === 'none' &&
            atom.el === 'O' &&
            e.order === 1 &&
            atom.h === 1 &&
            nb[e.to].length === 1
          ) {
            ols.push(a);
            continue;
          }
          const key = substituentOf(c, a, e.to, skeleton);
          if (!key) {
            bad = true;
            break;
          }
          subs.push({ key, at: a });
        }
        if (bad) break;
      }
      if (bad) continue;
      cands.push({ path, subs, ols });
    }
  }
  if (cands.length === 0) return null;
  const score = (x: Cand) => [x.ols.length, x.path.length, x.subs.length];
  const top = cands.reduce((m, x) => (compareList(score(x), score(m)) > 0 ? x : m), cands[0]);
  const best = cands.filter((x) => compareList(score(x), score(top)) === 0);
  const hasOl = top.ols.length > 0;
  if (hasOl && unsat) return null;

  let chosen: { cand: Cand; key: Key } | null = null;
  for (const cand of best) {
    const locOf = (a: number) => cand.path.indexOf(a) + 1;
    const subs = cand.subs.map((s) => ({ key: s.key, loc: locOf(s.at) }));
    const key = makeKey(
      head ? [1] : cand.ols.map(locOf).sort((p, q) => p - q),
      multiple.map((b) => Math.min(locOf(b.a), locOf(b.b))),
      subs
    );
    if (!chosen || compareKey(key, chosen.key) < 0) chosen = { cand, key };
  }
  const { cand } = chosen!;
  const locOf = (a: number) => cand.path.indexOf(a) + 1;
  let alkyl: Parent['alkyl'] = null;
  if (head && head.x!.kind === 'ester') {
    const o = nb[head.i].find((e) => e.order === 1 && mol.atoms[e.to].el === 'O')!.to;
    const target = nb[o].find((e) => e.to !== head.i)!.to;
    if (c.cation) alkyl = c.cation;
    else if (mol.atoms[target].el === 'C') alkyl = alkylName(c, target, o);
    if (!alkyl) return null;
  } else if (head && c.cation) alkyl = c.cation;
  return {
    shape: 'chain',
    n: cand.path.length,
    unsat,
    unsatLocs: multiple.map((b) => Math.min(locOf(b.a), locOf(b.b))),
    principal: cand.ols.length ? 'ol' : principal,
    principalLocs: head ? [1] : cand.ols.map(locOf).sort((p, q) => p - q),
    ols: cand.ols.map(locOf),
    subs: cand.subs.map((s) => ({ key: s.key, loc: locOf(s.at) })),
    alkyl,
  };
}

function ringParent(c: Context): Parent | null {
  const { mol, nb } = c;
  const members = [...c.ring].sort((p, q) => p - q);
  if (members.length < 3 || members.length > 8) return null;
  if (members.some((x) => !isC(c, x))) return null;
  const order: number[] = [members[0]];
  while (order.length < members.length) {
    const last = order[order.length - 1];
    const next = nb[last].find((e) => c.ring.has(e.to) && !order.includes(e.to));
    if (!next) break;
    order.push(next.to);
  }
  if (order.length !== members.length) return null;
  const n = order.length;
  if (!nb[order[n - 1]].some((e) => e.to === order[0])) return null;
  const aromatic = order.every((x) => mol.atoms[x].aromatic);
  if (aromatic && n !== 6) return null;
  if (!aromatic && order.some((x) => mol.atoms[x].aromatic)) return null;
  const skeleton = new Set(order);
  const ringBonds = order.map((x, k) => nb[x].find((e) => e.to === order[(k + 1) % n])!);
  const doubleAt = ringBonds.map((e, k) => (e.order === 2 ? k : -1)).filter((k) => k >= 0);
  const hasTriple = ringBonds.some((e) => e.order === 3);
  if (hasTriple || (!aromatic && doubleAt.length > 1)) return null;
  const unsat = !aromatic && doubleAt.length === 1 ? 'ene' : null;

  let principal: Principal = 'none';
  const subs: { key: string; at: number; ol: boolean }[] = [];
  let alkyl: Parent['alkyl'] = null;
  let headAtom = -1;
  for (const a of order) {
    for (const e of nb[a]) {
      if (skeleton.has(e.to)) continue;
      const atom = mol.atoms[e.to];
      const cx = isC(c, e.to) ? carboxyl(c, e.to) : null;
      if (cx) {
        if (!aromatic || principal !== 'none') return null;
        principal = c.cation ? 'ester' : cx.kind;
        headAtom = a;
        if (cx.kind === 'ester') {
          const o = nb[e.to].find((q) => q.order === 1 && mol.atoms[q.to].el === 'O')!.to;
          const target = nb[o].find((q) => q.to !== e.to)!.to;
          alkyl = c.cation ?? (mol.atoms[target].el === 'C' ? alkylName(c, target, o) : null);
          if (!alkyl) return null;
        } else if (c.cation) alkyl = c.cation;
        continue;
      }
      if (
        atom.el === 'O' &&
        e.order === 1 &&
        atom.h === 1 &&
        nb[e.to].length === 1 &&
        principal !== 'acid' &&
        principal !== 'ester'
      ) {
        subs.push({ key: 'hydroxy', at: a, ol: true });
        continue;
      }
      const key = substituentOf(c, a, e.to, skeleton);
      if (!key) return null;
      subs.push({ key, at: a, ol: false });
    }
  }
  if (principal === 'none') {
    const ols = subs.filter((s) => s.ol);
    if (ols.length === 1) {
      principal = 'ol';
      headAtom = ols[0].at;
    }
  }
  if (principal === 'acid' || principal === 'ester') {
    subs.forEach((s) => (s.ol = false));
  }
  if (!aromatic && (principal === 'acid' || principal === 'ester')) return null;
  const principalAtoms: number[] =
    principal === 'ol' ? [headAtom] : principal === 'none' ? [] : [headAtom];

  let chosen: { start: number; dir: number; key: Key } | null = null;
  for (let start = 0; start < n; start++)
    for (const dir of [1, -1]) {
      const locOf = (a: number) => {
        const idx = order.indexOf(a);
        return (((((idx - start) * dir) % n) + n) % n) + 1;
      };
      if (principalAtoms.length && locOf(principalAtoms[0]) !== 1) continue;
      let unsatLocs: number[] = [];
      if (unsat) {
        const k = doubleAt[0];
        const l1 = locOf(order[k]);
        const l2 = locOf(order[(k + 1) % n]);
        if (Math.min(l1, l2) !== 1 || Math.max(l1, l2) !== 2) continue;
        unsatLocs = [1];
      }
      const plain = subs
        .filter((s) => !(principal === 'ol' && s.ol))
        .map((s) => ({ key: s.key, loc: locOf(s.at) }));
      const key = makeKey(principalAtoms.length ? [1] : [], unsatLocs, plain);
      if (!chosen || compareKey(key, chosen.key) < 0) chosen = { start, dir, key };
    }
  if (!chosen) return null;
  const { start, dir } = chosen;
  const locOf = (a: number) => {
    const idx = order.indexOf(a);
    return (((((idx - start) * dir) % n) + n) % n) + 1;
  };
  return {
    shape: aromatic ? 'benzene' : 'ring',
    n,
    unsat,
    unsatLocs: unsat ? [1] : [],
    principal,
    principalLocs: principalAtoms.length ? [1] : [],
    ols: [],
    subs: subs
      .filter((s) => !(principal === 'ol' && s.ol))
      .map((s) => ({ key: s.key, loc: locOf(s.at) })),
    alkyl,
  };
}

function chooseParent(c: Context): Parent | null {
  const rings = components({
    atoms: c.mol.atoms,
    bonds: c.mol.bonds.filter((b) => c.ring.has(b.a) && c.ring.has(b.b)),
  }).filter((comp) => comp.some((x) => c.ring.has(x)));
  const ringBlocks = rings.filter((comp) => comp.length > 1 || c.ring.has(comp[0]));
  const real = ringBlocks.filter((comp) => comp.every((x) => c.ring.has(x)));
  if (real.length === 0) return chainParent(c);
  if (real.length > 1) {
    const phenyls = real.every(
      (comp) => comp.length === 6 && comp.every((x) => c.mol.atoms[x].aromatic)
    );
    if (!phenyls) return null;
    return chainParent(c);
  }
  const ringCarbons = real[0];
  const chainFirst = (): boolean => {
    for (let i = 0; i < c.mol.atoms.length; i++) {
      if (c.ring.has(i) || !isC(c, i)) continue;
      if (carboxyl(c, i)) {
        const carbons = c.nb[i].filter((e) => isC(c, e.to));
        if (carbons.length === 0 || carbons.some((e) => !c.ring.has(e.to))) return true;
      }
    }
    for (const b of c.mol.bonds)
      if (b.order > 1 && isC(c, b.a) && isC(c, b.b) && !c.ring.has(b.a) && !c.ring.has(b.b))
        return true;
    for (let i = 0; i < c.mol.atoms.length; i++) {
      if (c.mol.atoms[i].el !== 'O' || c.mol.atoms[i].h !== 1) continue;
      const to = c.nb[i][0]?.to;
      if (to !== undefined && isC(c, to) && !c.ring.has(to) && !carboxyl(c, to)) return true;
    }
    return false;
  };
  void ringCarbons;
  const ringed = new Set<number>(real[0]);
  const scoped: Context = { ...c, ring: ringed };
  if (chainFirst()) return chainParent(scoped);
  return ringParent(scoped);
}

function multiplied(count: number, lang: Lang): string | null {
  if (count === 1) return '';
  const m = lang === 'en' ? MULT_EN[count] : MULT_AR[count];
  return m ?? null;
}

function render(p: Parent, lang: Lang): string | null {
  const en = lang === 'en';
  const stem = en ? STEM_EN[p.n] : STEM_AR[p.n];
  const ring = p.shape === 'ring';
  const benzene = p.shape === 'benzene';
  if (!benzene && !stem) return null;

  const polyolPrefix = !en && p.ols.length > 1;
  const subs = [...p.subs];
  if (polyolPrefix) p.ols.forEach((loc) => subs.push({ key: 'hydroxy', loc }));

  const groups = new Map<string, number[]>();
  for (const s of subs) groups.set(s.key, [...(groups.get(s.key) ?? []), s.loc]);
  const ordered = [...groups.entries()]
    .map(([key, locs]) => ({ key, locs: locs.sort((a, b) => a - b) }))
    .sort((a, b) => SUBS[a.key].alpha.localeCompare(SUBS[b.key].alpha));

  const total = subs.length;
  const hasPrincipal = p.principal !== 'none';
  const hydrogens =
    p.shape === 'chain'
      ? 2 * p.n + 2 - (p.unsat === 'ene' ? 2 : p.unsat === 'yne' ? 4 : 0)
      : benzene
        ? 6
        : 2 * p.n - (p.unsat ? 2 : 0);
  const full = !hasPrincipal && total === hydrogens;
  const noLocs =
    full ||
    (p.shape === 'chain'
      ? p.n === 1 || (p.n === 2 && !hasPrincipal && total === 1)
      : total === 1 && !hasPrincipal && !p.unsat);

  const prefixParts: string[] = [];
  let lastFused = false;
  for (const g of ordered) {
    const mult = multiplied(g.locs.length, lang);
    if (mult === null) return null;
    const name = en ? SUBS[g.key].en : SUBS[g.key].ar;
    const locs = noLocs ? '' : g.locs.join(en ? ',' : ' ، ') + '-';
    prefixParts.push(
      en ? `${locs}${mult}${name}` : `${locs}${locs ? ' ' : ''}${mult ? mult + ' ' : ''}${name}`
    );
    lastFused = SUBS[g.key].fused;
  }

  const unsatLoc = (): string => {
    if (p.shape !== 'chain') return '';
    if (p.n <= 2 || (p.n === 3 && total === 0)) return '';
    return String(p.unsatLocs[0]);
  };
  const olLoc = (): string =>
    p.n <= 2 || p.shape !== 'chain' ? '' : p.principalLocs.join(en ? ',' : ' ، ');

  let parent = '';
  if (en) {
    if (benzene) {
      parent =
        p.principal === 'ol'
          ? 'phenol'
          : p.principal === 'acid'
            ? 'benzoic acid'
            : p.principal === 'ester'
              ? 'benzoate'
              : 'benzene';
    } else {
      const base = (ring ? 'cyclo' : '') + stem;
      if (p.principal === 'acid') parent = `${base}anoic acid`;
      else if (p.principal === 'ester') parent = `${base}anoate`;
      else if (p.principal === 'ol') {
        const nOl = p.ols.length || 1;
        const locs = olLoc();
        if (nOl > 1) parent = `${base}ane-${p.principalLocs.join(',')}-${MULT_EN[nOl]}ol`;
        else parent = locs ? `${base}an-${locs}-ol` : `${base}anol`;
      } else if (p.unsat) {
        const loc = unsatLoc();
        const end = p.unsat === 'ene' ? 'ene' : 'yne';
        parent = loc ? `${base}-${loc}-${end}` : `${base}${end}`;
      } else parent = `${base}ane`;
    }
  } else {
    if (benzene) {
      parent =
        p.principal === 'ol'
          ? 'فينول'
          : p.principal === 'acid'
            ? 'حمض البنزويك'
            : p.principal === 'ester'
              ? 'بنزوات'
              : 'بنزين';
    } else {
      if (p.principal === 'acid') parent = `حمض ال${stem}انويك`;
      else if (p.principal === 'ester') parent = `${stem}انوات`;
      else if (p.principal === 'ol' && !polyolPrefix) {
        const loc = olLoc();
        parent = `${loc ? loc + '- ' : ''}${stem}انول`;
      } else if (p.unsat) {
        const loc = unsatLoc();
        parent = `${loc ? loc + '- ' : ''}${stem}${p.unsat === 'ene' ? 'ين' : 'اين'}`;
      } else parent = `${stem}ان`;
      if (ring) parent += ' حلقي';
    }
  }

  if (en) {
    const name = prefixParts.join('-') + parent;
    return p.principal === 'ester' ? `${p.alkyl!.en} ${name}` : name;
  }
  const head = prefixParts.join(' -');
  let name: string;
  if (!head) name = parent;
  else if (parent.startsWith('حمض') || ring) name = `${head} ${parent}`;
  else if (/^\d/.test(parent)) name = `${head} -${parent}`;
  else name = `${head}${lastFused ? '' : ' '}${parent}`;
  if (p.principal === 'ester')
    return `${name} ${p.alkyl!.ar.startsWith('ال') ? p.alkyl!.ar : 'ال' + p.alkyl!.ar}`;
  return name;
}

export function nameOf(input: string | Molecule, lang: Lang): string | null {
  let mol = aromatize(foldHydrogens(typeof input === 'string' ? parseSmiles(input) : input));
  let cation: Context['cation'] = null;
  const comps = components(mol);
  if (comps.length === 2) {
    const metal = comps.find((comp) => comp.length === 1 && CATION[mol.atoms[comp[0]].el]);
    if (metal) {
      const m = metal[0];
      cation = CATION[mol.atoms[m].el];
      const keep = comps.find((comp) => comp !== metal)!;
      const map = new Map(keep.map((x, k) => [x, k]));
      mol = {
        atoms: keep.map((x) => {
          const a = { ...mol.atoms[x] };
          if (a.el === 'O' && a.charge === -1) {
            a.charge = 0;
            a.h = 1;
          }
          return a;
        }),
        bonds: mol.bonds
          .filter((b) => map.has(b.a))
          .map((b) => ({ ...b, a: map.get(b.a)!, b: map.get(b.b)! })),
      };
    }
  } else if (comps.length !== 1) return null;
  const metalBonded = mol.atoms.findIndex((a) => CATION[a.el]);
  if (metalBonded >= 0) {
    cation = CATION[mol.atoms[metalBonded].el];
    const keep = mol.atoms.map((_, i) => i).filter((i) => i !== metalBonded);
    const map = new Map(keep.map((x, k) => [x, k]));
    const oxygens = new Set(
      mol.bonds
        .filter((b) => b.a === metalBonded || b.b === metalBonded)
        .map((b) => (b.a === metalBonded ? b.b : b.a))
    );
    mol = {
      atoms: keep.map((x) => {
        const a = { ...mol.atoms[x] };
        if (oxygens.has(x)) {
          a.h = 1;
          a.charge = 0;
        }
        return a;
      }),
      bonds: mol.bonds
        .filter((b) => b.a !== metalBonded && b.b !== metalBonded)
        .map((b) => ({ ...b, a: map.get(b.a)!, b: map.get(b.b)! })),
    };
  }
  const allowed = new Set(['C', 'O', 'N', 'F', 'Cl', 'Br', 'I']);
  if (mol.atoms.some((a) => !allowed.has(a.el))) return null;
  const radical = mol.atoms.some(
    (a, i) => a.charge === 0 && a.bracket && implicitHydrogens(mol, i) !== a.h
  );
  if (radical) return null;
  const nb = adjacency(mol);
  const c: Context = { mol, nb, ring: ringAtoms(mol, nb), cation };
  const parent = chooseParent(c);
  if (!parent) return null;
  return render(parent, lang);
}

const ARABIC_INDIC = '٠١٢٣٤٥٦٧٨٩';
const EXTENDED_INDIC = '۰۱۲۳۴۵۶۷۸۹';

export function normalizeName(text: string): string {
  let out = text.normalize('NFKC');
  out = out.replace(/[٠-٩]/g, (d) => String(ARABIC_INDIC.indexOf(d)));
  out = out.replace(/[۰-۹]/g, (d) => String(EXTENDED_INDIC.indexOf(d)));
  out = out.replace(/[ً-ٰٟـ]/g, '');
  out = out.replace(/[ىي]/g, 'ي').replace(/ة/g, 'ه').replace(/[أإآ]/g, 'ا');
  out = out.replace(/[،٫٬,;]/g, ',');
  out = out.replace(/[‐-―−]/g, '-');
  out = out.replace(/حمض\s+ال/g, 'حمض ');
  out = out.replace(/[\s\-,()$]/g, '');
  return out.toLowerCase();
}
