import { drawMolecule, symbolOf, type Drawing, type NodeRef } from './draw';
import { components, neighborsOf, parseSmiles, SmilesError, type Molecule } from './smiles';

export class ReactionError extends Error {
  column: number;
  constructor(message: string, column = 0) {
    super(message);
    this.name = 'ReactionError';
    this.column = column;
  }
}

export interface Pt {
  x: number;
  y: number;
}

export type Fade = 'stay' | 'out' | 'in';

export interface MovingAtom {
  id: string;
  from: Pt;
  to: Pt;
  text: string;
  fade: Fade;
  maps: number[];
}

export interface MovingLine {
  id: string;
  bond: string;
  from: [number, number, number, number];
  to: [number, number, number, number];
  fade: Fade;
  broken: boolean;
  formed: boolean;
  maps: number[];
}

export interface MovingRing {
  id: string;
  from: { x: number; y: number; r: number };
  to: { x: number; y: number; r: number };
  fade: Fade;
}

export interface ReactionDrawing {
  atoms: MovingAtom[];
  lines: MovingLine[];
  rings: MovingRing[];
  width: number;
  height: number;
  maps: number[];
  reactants: Molecule;
  products: Molecule;
}

interface Node {
  key: string;
  ref: NodeRef;
  pos: Pt;
  text: string;
  map?: number;
  h: boolean;
  owner?: string;
  home: number;
}

interface Ent {
  id: string;
  h: boolean;
  text0?: string;
  text1?: string;
  p0?: Pt;
  p1?: Pt;
  map?: number;
}

interface Side {
  drawing: Drawing;
  nodes: Node[];
  at: Map<string, Node>;
  hmaps: { map: number; ownerMap: number }[];
}

const key = (ref: NodeRef) => `${ref[0]}${ref[1]}`;

export function splitReaction(src: string): { left: string; right: string; offset: number } {
  const at = src.indexOf('>>');
  if (at < 0)
    throw new ReactionError(
      'A reaction needs ">>" between the reactants and the products, as in "C=C.BrBr>>BrCCBr".',
      0
    );
  if (src.indexOf('>>', at + 1) >= 0 && src.indexOf('>>', at + 1) !== at + 1)
    throw new ReactionError('A reaction has only one ">>".', src.indexOf('>>', at + 2));
  return { left: src.slice(0, at), right: src.slice(at + 2), offset: at + 2 };
}

function parseSide(text: string, offset: number, what: string): Molecule {
  if (text.length === 0)
    throw new ReactionError(`There is nothing on the ${what} side.`, offset === 0 ? 0 : offset);
  try {
    return parseSmiles(text);
  } catch (e) {
    if (e instanceof SmilesError)
      throw new ReactionError(`${what}: ${e.message}`, e.column + offset);
    throw e;
  }
}

export function sideCounts(mol: Molecule): { atoms: Record<string, number>; charge: number } {
  const atoms: Record<string, number> = {};
  let charge = 0;
  for (const a of mol.atoms) {
    atoms[a.el] = (atoms[a.el] ?? 0) + 1;
    if (a.h > 0) atoms.H = (atoms.H ?? 0) + a.h;
    charge += a.charge;
  }
  return { atoms, charge };
}

function formulaOf(counts: Record<string, number>): string {
  const els = Object.keys(counts).sort((x, y) => {
    const rank = (e: string) => (e === 'C' ? 0 : e === 'H' ? 1 : 2);
    return rank(x) - rank(y) || (x < y ? -1 : 1);
  });
  return els.map((e) => e + (counts[e] > 1 ? counts[e] : '')).join('');
}

function checkMaps(mol: Molecule, what: string): Map<number, number> {
  const seen = new Map<number, number>();
  for (let i = 0; i < mol.atoms.length; i++) {
    const m = mol.atoms[i].map;
    if (m === undefined) continue;
    if (seen.has(m))
      throw new ReactionError(
        `Atom map ${m} is used twice on the ${what} side, and a map names one atom.`,
        mol.atoms[i].col
      );
    seen.set(m, i);
  }
  return seen;
}

export function checkReaction(src: string): {
  reactants: Molecule;
  products: Molecule;
  offset: number;
} {
  const { left, right, offset } = splitReaction(src);
  const reactants = parseSide(left, 0, 'reactants');
  const products = parseSide(right, offset, 'products');
  const [rm, pm] = [checkMaps(reactants, 'reactants'), checkMaps(products, 'products')];
  for (const [m, i] of rm) {
    const j = pm.get(m);
    if (j === undefined)
      throw new ReactionError(
        `Atom map ${m} is on the reactants but nowhere on the products, so the atom would vanish. Map it on the products too, or take the map off.`,
        reactants.atoms[i].col
      );
    if (reactants.atoms[i].el !== products.atoms[j].el)
      throw new ReactionError(
        `Atom map ${m} is ${reactants.atoms[i].el} on the reactants and ${products.atoms[j].el} on the products, and an atom does not change element.`,
        products.atoms[j].col + offset
      );
  }
  for (const [m, j] of pm)
    if (!rm.has(m))
      throw new ReactionError(
        `Atom map ${m} is on the products but nowhere on the reactants, so the atom would appear from nothing. Map it on the reactants too, or take the map off.`,
        products.atoms[j].col + offset
      );

  const [a, b] = [sideCounts(reactants), sideCounts(products)];
  const els = new Set([...Object.keys(a.atoms), ...Object.keys(b.atoms)]);
  const off = [...els].filter((e) => (a.atoms[e] ?? 0) !== (b.atoms[e] ?? 0));
  if (off.length)
    throw new ReactionError(
      `The atoms are not conserved: the reactants hold ${formulaOf(a.atoms)} and the products ${formulaOf(b.atoms)} (${off
        .map((e) => `${e}: ${a.atoms[e] ?? 0} against ${b.atoms[e] ?? 0}`)
        .join(', ')}). Count the hydrogens a bracket atom carries too.`,
      0
    );
  if (a.charge !== b.charge)
    throw new ReactionError(
      `The charge is not conserved: ${a.charge} on the reactants and ${b.charge} on the products.`,
      0
    );
  return { reactants, products, offset };
}

function sideOf(input: Molecule, offset: number): Side {
  const nb = neighborsOf(input);
  const hmaps: Side['hmaps'] = [];
  const mol: Molecule = { atoms: input.atoms.map((a) => ({ ...a })), bonds: input.bonds };
  input.atoms.forEach((a, i) => {
    if (a.el !== 'H' || a.map === undefined || a.charge !== 0 || nb[i].length !== 1) return;
    const owner = input.atoms[nb[i][0]];
    if (owner.el === 'H' || owner.el === '*') return;
    if (owner.map === undefined)
      throw new ReactionError(
        `Atom map ${a.map} is on a hydrogen whose ${owner.el} has no map. Map the ${owner.el} too, so the hydrogen has an atom to leave or join.`,
        a.col + offset
      );
    hmaps.push({ map: a.map, ownerMap: owner.map });
    delete mol.atoms[i].map;
  });
  const drawing = drawMolecule(mol, 'full');
  const folded = drawing.molecule;
  const nodes: Node[] = [];
  const at = new Map<string, Node>();
  folded.atoms.forEach((a, i) => {
    const label = drawing.atoms.find((l) => l.id === drawing.atomIds[i]);
    if (!label) return;
    const ref: NodeRef = ['a', i];
    const node: Node = {
      key: key(ref),
      ref,
      pos: { x: label.x, y: label.y },
      text: label.text,
      h: a.el === 'H',
      home: i,
      ...(a.map !== undefined && { map: a.map }),
    };
    nodes.push(node);
    at.set(node.key, node);
  });
  drawing.hydrogens.forEach((hy, i) => {
    const ref: NodeRef = ['h', i];
    const node: Node = {
      key: key(ref),
      ref,
      pos: { x: hy.x, y: hy.y },
      text: 'H',
      h: true,
      owner: key(['a', drawing.hydrogenOf[i]]),
      home: drawing.hydrogenOf[i],
    };
    nodes.push(node);
    at.set(node.key, node);
  });
  return { drawing, nodes, at, hmaps };
}

const TURN_COST = 1.5;

function remap(S: Side, members: Set<number> | null, fn: (x: number, y: number) => Pt) {
  const has = (i: number) => members === null || members.has(i);
  const homeOf = (ref: NodeRef) => (ref[0] === 'a' ? ref[1] : S.drawing.hydrogenOf[ref[1]]);
  const move = (x: number, y: number): Pt => {
    const m = fn(x, y);
    return { x: round(m.x), y: round(m.y) };
  };
  for (const n of S.nodes) if (has(n.home)) n.pos = move(n.pos.x, n.pos.y);
  for (const b of S.drawing.bonds) {
    if (!has(homeOf(b.ends[0]))) continue;
    for (const l of b.lines) {
      const [u, v] = [move(l.x1, l.y1), move(l.x2, l.y2)];
      [l.x1, l.y1, l.x2, l.y2] = [u.x, u.y, v.x, v.y];
    }
  }
  for (const r of S.drawing.rings)
    if (has(r.atoms[0])) {
      const c = move(r.x, r.y);
      [r.x, r.y] = [c.x, c.y];
    }
}

const GAP = 1.2;

function orient(P: Side, R: Side) {
  const there = new Map<number, Pt>();
  for (const n of R.nodes) if (!n.h && n.map !== undefined) there.set(n.map, n.pos);
  const placed: { members: Set<number>; nodes: Node[] }[] = [];
  for (const comp of components(P.drawing.molecule)) {
    const members = new Set(comp);
    const mine = P.nodes.filter((n) => members.has(n.home));
    const xs = mine.map((n) => n.pos.x);
    const ys = mine.map((n) => n.pos.y);
    const cx = (Math.min(...xs) + Math.max(...xs)) / 2;
    const cy = (Math.min(...ys) + Math.max(...ys)) / 2;
    const mapped = mine.filter((n) => !n.h && n.map !== undefined && there.has(n.map));
    type Turn = (x: number, y: number) => Pt;
    const turns: [Turn, number][] = [
      [(x, y) => ({ x, y }), 1],
      [(x, y) => ({ x: -x, y }), 1],
      [(x, y) => ({ x, y: -y }), 1],
      [(x, y) => ({ x: -x, y: -y }), 1],
      [(x, y) => ({ x: -y, y: x }), TURN_COST],
      [(x, y) => ({ x: y, y: -x }), TURN_COST],
      [(x, y) => ({ x: y, y: x }), TURN_COST],
      [(x, y) => ({ x: -y, y: -x }), TURN_COST],
    ];
    let best = turns[0][0];
    let bestCost = Infinity;
    let shift: Pt = { x: 0, y: 0 };
    for (const [turn, weight] of turns) {
      const spots = mapped.map((n) => {
        const m = turn(n.pos.x - cx, n.pos.y - cy);
        return { m, q: there.get(n.map!)! };
      });
      const dx = spots.length
        ? spots.reduce((t, o) => t + o.q.x - cx - o.m.x, 0) / spots.length
        : 0;
      const dy = spots.length
        ? spots.reduce((t, o) => t + o.q.y - cy - o.m.y, 0) / spots.length
        : 0;
      const cost =
        weight *
        spots.reduce(
          (t, o) => t + (cx + dx + o.m.x - o.q.x) ** 2 + (cy + dy + o.m.y - o.q.y) ** 2,
          0
        );
      if (cost < bestCost - 1e-9) {
        bestCost = cost;
        best = turn;
        shift = { x: dx, y: dy };
      }
    }
    remap(P, members, (x, y) => {
      const m = best(x - cx, y - cy);
      return { x: cx + shift.x + m.x, y: cy + shift.y + m.y };
    });
    placed.push({ members, nodes: mine });
  }
  const box = (c: { nodes: Node[] }) => ({
    x0: Math.min(...c.nodes.map((n) => n.pos.x)),
    x1: Math.max(...c.nodes.map((n) => n.pos.x)),
    y0: Math.min(...c.nodes.map((n) => n.pos.y)),
    y1: Math.max(...c.nodes.map((n) => n.pos.y)),
  });
  placed.sort((a, b) => box(a).x0 - box(b).x0);
  for (let i = 1; i < placed.length; i++) {
    const here = box(placed[i]);
    let push = 0;
    for (let k = 0; k < i; k++) {
      const there = box(placed[k]);
      const apart = here.y0 > there.y1 + GAP || here.y1 < there.y0 - GAP;
      if (!apart && here.x0 + push < there.x1 + GAP) push = there.x1 + GAP - here.x0;
    }
    if (push > 0) remap(P, placed[i].members, (x, y) => ({ x: x + push, y }));
  }
}

function recenter(R: Side, P: Side) {
  const all = [...R.nodes, ...P.nodes];
  const xs = all.map((n) => n.pos.x);
  const ys = all.map((n) => n.pos.y);
  const cx = (Math.min(...xs) + Math.max(...xs)) / 2;
  const cy = (Math.min(...ys) + Math.max(...ys)) / 2;
  for (const S of [R, P]) remap(S, null, (x, y) => ({ x: x - cx, y: y - cy }));
}

const dist = (a: Pt, b: Pt) => Math.hypot(a.x - b.x, a.y - b.y);

function matchNearest<A, B>(xs: A[], ys: B[], cost: (x: A, y: B) => number): [A, B][] {
  const pairs: { i: number; j: number; c: number }[] = [];
  xs.forEach((x, i) => ys.forEach((y, j) => pairs.push({ i, j, c: cost(x, y) })));
  pairs.sort((p, q) => p.c - q.c || p.i - q.i || p.j - q.j);
  const usedX = new Set<number>();
  const usedY = new Set<number>();
  const out: [A, B][] = [];
  for (const p of pairs) {
    if (usedX.has(p.i) || usedY.has(p.j)) continue;
    usedX.add(p.i);
    usedY.add(p.j);
    out.push([xs[p.i], ys[p.j]]);
  }
  return out;
}

const round = (n: number) => Math.round(n * 1e6) / 1e6;

export function drawReaction(src: string): ReactionDrawing {
  const { reactants, products, offset } = checkReaction(src);
  const [R, P] = [sideOf(reactants, 0), sideOf(products, offset)];

  orient(P, R);
  recenter(R, P);

  const ents: Ent[] = [];
  const entOf = new Map<string, number>();
  const sideEnt = (side: 'r' | 'p', k: string) => entOf.get(`${side}:${k}`);
  const bind = (side: 'r' | 'p', node: Node, idx: number) => entOf.set(`${side}:${node.key}`, idx);

  const heavyR = R.nodes.filter((n) => !n.h);
  const heavyP = P.nodes.filter((n) => !n.h);
  const pByMap = new Map<number, Node>();
  for (const n of heavyP) if (n.map !== undefined) pByMap.set(n.map, n);
  const takenP = new Set<string>();
  for (const n of heavyR) {
    const mate = n.map !== undefined ? pByMap.get(n.map) : undefined;
    const e: Ent = {
      id: '',
      h: false,
      text0: n.text,
      p0: n.pos,
      ...(n.map !== undefined && { map: n.map }),
    };
    if (mate) {
      e.text1 = mate.text;
      e.p1 = mate.pos;
      takenP.add(mate.key);
      bind('p', mate, ents.length);
    }
    bind('r', n, ents.length);
    ents.push(e);
  }
  for (const n of heavyP) {
    if (takenP.has(n.key)) continue;
    bind('p', n, ents.length);
    ents.push({ id: '', h: false, text1: n.text, p1: n.pos });
  }

  const hR = R.nodes.filter((n) => n.h);
  const hP = P.nodes.filter((n) => n.h);
  const hEnt = (side: 'r' | 'p', n: Node, mate?: Node) => {
    const idx = ents.length;
    ents.push({
      id: '',
      h: true,
      text0: 'H',
      text1: 'H',
      ...(side === 'r' ? { p0: n.pos } : { p1: n.pos }),
      ...(mate && { p1: mate.pos }),
    });
    bind(side, n, idx);
    if (mate) bind('p', mate, idx);
  };
  const doneR = new Set<string>();
  const doneP = new Set<string>();
  const pair = (r: Node, p: Node) => {
    hEnt('r', r, p);
    doneR.add(r.key);
    doneP.add(p.key);
  };

  const hcands = (S: Side) => {
    const out = new Map<number, Node[]>();
    for (const { map, ownerMap } of S.hmaps) {
      const owner = S.nodes.find((n) => !n.h && n.map === ownerMap);
      if (owner)
        out.set(
          map,
          S.nodes.filter((n) => n.owner === owner.key)
        );
    }
    for (const n of S.nodes)
      if (n.h && n.owner === undefined && n.map !== undefined) out.set(n.map, [n]);
    return out;
  };
  const [cR, cP] = [hcands(R), hcands(P)];
  for (const m of [...cR.keys()].sort((a, b) => a - b)) {
    const [xs, ys] = [
      (cR.get(m) ?? []).filter((n) => !doneR.has(n.key)),
      (cP.get(m) ?? []).filter((n) => !doneP.has(n.key)),
    ];
    for (const [a, b] of matchNearest(xs, ys, (x, y) => dist(x.pos, y.pos)).slice(0, 1)) pair(a, b);
  }

  const ownerEnt = (side: 'r' | 'p', n: Node) =>
    n.owner !== undefined ? sideEnt(side, n.owner) : undefined;
  const byOwner = new Map<number, { r: Node[]; p: Node[] }>();
  for (const n of hR.filter((n) => !doneR.has(n.key))) {
    const o = ownerEnt('r', n);
    if (o === undefined) continue;
    if (!byOwner.has(o)) byOwner.set(o, { r: [], p: [] });
    byOwner.get(o)!.r.push(n);
  }
  for (const n of hP.filter((n) => !doneP.has(n.key))) {
    const o = ownerEnt('p', n);
    if (o === undefined) continue;
    if (!byOwner.has(o)) byOwner.set(o, { r: [], p: [] });
    byOwner.get(o)!.p.push(n);
  }
  for (const [o, { r, p }] of byOwner) {
    const e = ents[o];
    if (e.p0 === undefined || e.p1 === undefined) continue;
    const [c0, c1] = [e.p0, e.p1];
    const rel = (n: Node, c: Pt): Pt => ({ x: n.pos.x - c.x, y: n.pos.y - c.y });
    for (const [a, b] of matchNearest(r, p, (x, y) => dist(rel(x, c0), rel(y, c1)))) pair(a, b);
  }

  const free = (n: Node, side: 'r' | 'p') => {
    const o = ownerEnt(side, n);
    if (o === undefined) return true;
    return ents[o].map !== undefined;
  };
  const poolR = hR.filter((n) => !doneR.has(n.key) && free(n, 'r'));
  const poolP = hP.filter((n) => !doneP.has(n.key) && free(n, 'p'));
  for (const [a, b] of matchNearest(poolR, poolP, (x, y) => dist(x.pos, y.pos))) pair(a, b);

  for (const n of hR) if (!doneR.has(n.key)) hEnt('r', n);
  for (const n of hP) if (!doneP.has(n.key)) hEnt('p', n);

  const counts: Record<string, number> = {};
  ents.forEach((e) => {
    if (e.h) return;
    const el = symbolOf(e.text0 ?? e.text1 ?? 'X');
    counts[el] = (counts[el] ?? 0) + 1;
    e.id = `${el}${counts[el]}`;
  });
  let hCount = 0;
  ents.forEach((e) => {
    if (e.h) e.id = `H${++hCount}`;
  });

  const fadeOf = (e: Ent): Fade => (e.p0 && e.p1 ? 'stay' : e.p0 ? 'out' : 'in');
  const from = (e: Ent): Pt => e.p0 ?? e.p1!;
  const to = (e: Ent): Pt => e.p1 ?? e.p0!;
  const shift = (e: Ent): Pt => ({ x: to(e).x - from(e).x, y: to(e).y - from(e).y });
  const mapsOf = (...es: Ent[]) => es.map((e) => e.map).filter((m): m is number => m !== undefined);

  const atoms: MovingAtom[] = [];
  ents.forEach((e) => {
    if (e.text0 && e.text1 && e.text0 !== e.text1) {
      atoms.push({
        id: e.id,
        from: from(e),
        to: to(e),
        text: e.text0,
        fade: 'out',
        maps: mapsOf(e),
      });
      atoms.push({
        id: `${e.id}_to`,
        from: from(e),
        to: to(e),
        text: e.text1,
        fade: 'in',
        maps: mapsOf(e),
      });
      return;
    }
    atoms.push({
      id: e.id,
      from: from(e),
      to: to(e),
      text: (e.text0 ?? e.text1)!,
      fade: fadeOf(e),
      maps: mapsOf(e),
    });
  });

  interface Bond {
    ends: [number, number];
    lines: [number, number, number, number][];
    flip: boolean;
  }
  const bondsOf = (side: 'r' | 'p', s: Side): Map<string, Bond> => {
    const out = new Map<string, Bond>();
    for (const b of s.drawing.bonds) {
      const [x, y] = [sideEnt(side, key(b.ends[0])), sideEnt(side, key(b.ends[1]))];
      if (x === undefined || y === undefined) continue;
      out.set(`${Math.min(x, y)}_${Math.max(x, y)}`, {
        ends: [x, y],
        lines: b.lines.map((l) => [l.x1, l.y1, l.x2, l.y2]),
        flip: false,
      });
    }
    return out;
  };
  const [bR, bP] = [bondsOf('r', R), bondsOf('p', P)];

  const lines: MovingLine[] = [];
  const nameOf = (a: Ent, b: Ent) => `${a.id}_${b.id}`;
  const displaced = (
    l: [number, number, number, number],
    ends: [number, number],
    sign: 1 | -1
  ): [number, number, number, number] => {
    const [u, v] = [shift(ents[ends[0]]), shift(ents[ends[1]])];
    return [
      round(l[0] + sign * u.x),
      round(l[1] + sign * u.y),
      round(l[2] + sign * v.x),
      round(l[3] + sign * v.y),
    ];
  };
  const swapped = (l: [number, number, number, number]): [number, number, number, number] => [
    l[2],
    l[3],
    l[0],
    l[1],
  ];
  const push = (
    bond: string,
    k: number,
    fromL: [number, number, number, number],
    toL: [number, number, number, number],
    fade: Fade,
    ends: [number, number],
    kind: 'stay' | 'broken' | 'formed'
  ) =>
    lines.push({
      id: `${bond}.${k + 1}`,
      bond,
      from: fromL,
      to: toL,
      fade,
      broken: kind === 'broken',
      formed: kind === 'formed',
      maps: mapsOf(ents[ends[0]], ents[ends[1]]),
    });

  for (const [k, br] of bR) {
    const bp = bP.get(k);
    const bond = nameOf(ents[br.ends[0]], ents[br.ends[1]]);
    if (!bp) {
      br.lines.forEach((l, n) =>
        push(bond, n, l, displaced(l, br.ends, 1), 'out', br.ends, 'broken')
      );
      continue;
    }
    const aligned = bp.ends[0] === br.ends[0];
    const common = Math.min(br.lines.length, bp.lines.length);
    for (let n = 0; n < common; n++) {
      const target = aligned ? bp.lines[n] : swapped(bp.lines[n]);
      push(bond, n, br.lines[n], target, 'stay', br.ends, 'stay');
    }
    for (let n = common; n < br.lines.length; n++)
      push(bond, n, br.lines[n], displaced(br.lines[n], br.ends, 1), 'out', br.ends, 'broken');
    for (let n = common; n < bp.lines.length; n++) {
      const target = aligned ? bp.lines[n] : swapped(bp.lines[n]);
      push(bond, n, displaced(target, br.ends, -1), target, 'in', br.ends, 'formed');
    }
  }
  for (const [k, bp] of bP) {
    if (bR.has(k)) continue;
    const bond = nameOf(ents[bp.ends[0]], ents[bp.ends[1]]);
    bp.lines.forEach((l, n) =>
      push(bond, n, displaced(l, bp.ends, -1), l, 'in', bp.ends, 'formed')
    );
  }

  const ringSet = (side: 'r' | 'p', atomsIdx: number[]) =>
    atomsIdx
      .map((i) => sideEnt(side, key(['a', i])))
      .sort((x, y) => (x ?? -1) - (y ?? -1))
      .join(',');
  const rings: MovingRing[] = [];
  const ringP = new Map(P.drawing.rings.map((r) => [ringSet('p', r.atoms), r]));
  const usedRing = new Set<string>();
  R.drawing.rings.forEach((r, i) => {
    const k = ringSet('r', r.atoms);
    const mate = ringP.get(k);
    if (mate) usedRing.add(k);
    rings.push({
      id: `ring${i + 1}`,
      from: { x: r.x, y: r.y, r: r.r },
      to: mate ? { x: mate.x, y: mate.y, r: mate.r } : { x: r.x, y: r.y, r: r.r },
      fade: mate ? 'stay' : 'out',
    });
  });
  let extra = rings.length;
  P.drawing.rings.forEach((r) => {
    if (usedRing.has(ringSet('p', r.atoms))) return;
    extra++;
    rings.push({
      id: `ring${extra}`,
      from: { x: r.x, y: r.y, r: r.r },
      to: { x: r.x, y: r.y, r: r.r },
      fade: 'in',
    });
  });

  const pts = atoms.flatMap((a) => [a.from, a.to]);
  return {
    atoms,
    lines,
    rings,
    width: round(Math.max(...pts.map((p) => p.x)) - Math.min(...pts.map((p) => p.x))),
    height: round(Math.max(...pts.map((p) => p.y)) - Math.min(...pts.map((p) => p.y))),
    maps: [...new Set(atoms.flatMap((a) => a.maps))].sort((a, b) => a - b),
    reactants,
    products,
  };
}
