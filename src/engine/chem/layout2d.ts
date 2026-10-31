import { parseSmiles, kekulize, components, type Molecule } from './smiles';
import { foldHydrogens } from './canon';

export type View = 'full' | 'condensed' | 'skeletal';

export class LayoutError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'LayoutError';
  }
}

export interface DrawnAtom {
  index: number;
  el: string;
  x: number;
  y: number;
  label: string | null;
}

export interface DrawnHydrogen {
  of: number;
  x: number;
  y: number;
}

export interface DrawnBond {
  a: number;
  b: number;
  order: number;
  aromatic: boolean;
}

export interface DrawnRing {
  atoms: number[];
  x: number;
  y: number;
  radius: number;
  circle: boolean;
}

export interface Layout {
  view: View;
  molecule: Molecule;
  atoms: DrawnAtom[];
  hydrogens: DrawnHydrogen[];
  bonds: DrawnBond[];
  rings: DrawnRing[];
  width: number;
  height: number;
  conflicts: number;
}

export interface LayoutOptions {
  aromatic?: 'circle' | 'kekule';
}

interface Pt {
  x: number;
  y: number;
}

interface Edge {
  to: number;
  bond: number;
}

const DEG = Math.PI / 180;
const TAU = Math.PI * 2;
const MIN_FREE = 0.75;
const H_LENGTH_SKELETON = 0.65;

const step = (p: Pt, angle: number, length = 1): Pt => ({
  x: p.x + Math.cos(angle) * length,
  y: p.y - Math.sin(angle) * length,
});
const angleOf = (from: Pt, to: Pt) => Math.atan2(-(to.y - from.y), to.x - from.x);
const dist = (a: Pt, b: Pt) => Math.hypot(a.x - b.x, a.y - b.y);
const norm = (a: number) => ((a % TAU) + TAU) % TAU;

function cross(o: Pt, a: Pt, b: Pt) {
  return (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
}

export function segmentsCross(p1: Pt, p2: Pt, p3: Pt, p4: Pt): boolean {
  const eps = 1e-9;
  const d1 = cross(p3, p4, p1);
  const d2 = cross(p3, p4, p2);
  const d3 = cross(p1, p2, p3);
  const d4 = cross(p1, p2, p4);
  return d1 * d2 < -eps && d3 * d4 < -eps;
}

function pointSegment(p: Pt, a: Pt, b: Pt): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len2 = dx * dx + dy * dy;
  const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2));
  return dist(p, { x: a.x + t * dx, y: a.y + t * dy });
}

function findRings(mol: Molecule, nodes: number[], nb: Edge[][]): number[][] {
  const inComp = new Set(nodes);
  const bondCount = mol.bonds.filter((b) => inComp.has(b.a)).length;
  const need = bondCount - nodes.length + 1;
  if (need <= 0) return [];
  const found = new Map<string, number[]>();
  mol.bonds.forEach((b, bi) => {
    if (!inComp.has(b.a)) return;
    const prev = new Map<number, number>([[b.a, -1]]);
    const queue = [b.a];
    for (let k = 0; k < queue.length && !prev.has(b.b); k++)
      for (const e of nb[queue[k]]) {
        if (e.bond === bi || prev.has(e.to)) continue;
        prev.set(e.to, queue[k]);
        queue.push(e.to);
      }
    if (!prev.has(b.b)) return;
    const cycle: number[] = [];
    for (let x = b.b; x !== -1; x = prev.get(x)!) cycle.push(x);
    cycle.reverse();
    const key = [...cycle].sort((p, q) => p - q).join(',');
    if (!found.has(key)) found.set(key, cycle);
  });
  const candidates = [...found.values()].sort((p, q) => p.length - q.length);
  const edgeIndex = (x: number, y: number) =>
    mol.bonds.findIndex((b) => (b.a === x && b.b === y) || (b.a === y && b.b === x));
  const basis: Set<number>[] = [];
  const chosen: number[][] = [];
  for (const cycle of candidates) {
    let vec = new Set(cycle.map((x, k) => edgeIndex(x, cycle[(k + 1) % cycle.length])));
    for (const row of basis) {
      const lead = Math.min(...row);
      if (vec.has(lead)) vec = new Set([...vec, ...row].filter((e) => vec.has(e) !== row.has(e)));
    }
    if (vec.size === 0) continue;
    basis.push(vec);
    chosen.push(cycle);
    if (chosen.length === need) break;
  }
  return chosen;
}

interface RingSystem {
  rings: number[][];
  atoms: Set<number>;
}

function ringSystems(rings: number[][]): RingSystem[] {
  const systems: RingSystem[] = [];
  for (const ring of rings) {
    const touching = systems.filter((s) => ring.some((x) => s.atoms.has(x)));
    const merged: RingSystem = { rings: [ring], atoms: new Set(ring) };
    for (const s of touching) {
      merged.rings.push(...s.rings);
      s.atoms.forEach((x) => merged.atoms.add(x));
      systems.splice(systems.indexOf(s), 1);
    }
    systems.push(merged);
  }
  for (const s of systems)
    for (let i = 0; i < s.rings.length; i++)
      for (let j = i + 1; j < s.rings.length; j++) {
        const shared = s.rings[i].filter((x) => s.rings[j].includes(x)).length;
        if (shared === 1) throw new LayoutError('Spiro rings are not supported.');
        if (shared > 2) throw new LayoutError('Bridged rings are not supported.');
      }
  return systems;
}

interface Placement {
  pos: (Pt | null)[];
  rings: { atoms: number[]; c: Pt; r: number }[];
  segments: [number, number][];
  conflicts: number;
}

function ringRadius(n: number) {
  return 1 / (2 * Math.sin(Math.PI / n));
}

function placeSystem(
  system: RingSystem,
  place: Placement,
  entry: number | null,
  dir: number,
  origin: Pt
) {
  const { pos } = place;
  const todo = [...system.rings];
  const firstIndex =
    entry === null
      ? 0
      : Math.max(
          0,
          todo.findIndex((r) => r.includes(entry))
        );
  const first = todo.splice(firstIndex, 1)[0];
  const n = first.length;
  const R = ringRadius(n);
  let ring = first;
  let center: Pt;
  let start: number;
  if (entry !== null) {
    const at = first.indexOf(entry);
    ring = [...first.slice(at), ...first.slice(0, at)];
    center = step(pos[entry]!, dir, R);
    start = dir + Math.PI;
  } else {
    center = origin;
    start = Math.PI / 2;
  }
  ring.forEach((v, k) => {
    pos[v] = step(center, start + (k * TAU) / n, R);
  });
  place.rings.push({ atoms: ring, c: center, r: R });
  while (todo.length) {
    const at = todo.findIndex((r) => r.filter((x) => pos[x]).length === 2);
    if (at < 0) throw new LayoutError('This ring system could not be laid out.');
    const next = todo.splice(at, 1)[0];
    const m = next.length;
    const placedAtoms = next.filter((x) => pos[x]);
    let [u, v] = placedAtoms;
    const k = next.indexOf(v);
    if (next[(k + 1) % m] !== u && next[(k + m - 1) % m] !== u)
      throw new LayoutError('This ring system could not be laid out.');
    const neighbor = place.rings.find((r) => r.atoms.includes(u) && r.atoms.includes(v))!;
    const mid = { x: (pos[u]!.x + pos[v]!.x) / 2, y: (pos[u]!.y + pos[v]!.y) / 2 };
    const away = angleOf(neighbor.c, mid);
    const Rm = ringRadius(m);
    const c2 = step(mid, away, Rm * Math.cos(Math.PI / m));
    const sign = norm(angleOf(c2, pos[u]!) - angleOf(c2, pos[v]!)) < Math.PI ? -1 : 1;
    const base = angleOf(c2, pos[v]!);
    const around = [...next.slice(k), ...next.slice(0, k)];
    if (around[1] === u) {
      around.reverse();
      around.unshift(around.pop()!);
    }
    around.forEach((x, j) => {
      if (!pos[x]) pos[x] = step(c2, base + sign * ((j * TAU) / m), Rm);
    });
    place.rings.push({ atoms: next, c: c2, r: Rm });
    u = v;
  }
}

function subtreeSize(nb: Edge[][], from: number, via: number): number {
  const seen = new Set([from, via]);
  const queue = [from];
  for (let k = 0; k < queue.length; k++)
    for (const e of nb[queue[k]])
      if (!seen.has(e.to)) {
        seen.add(e.to);
        queue.push(e.to);
      }
  return queue.length;
}

function farthest(nb: Edge[][], from: number, nodes: Set<number>): number {
  const dist = new Map([[from, 0]]);
  const queue = [from];
  for (let k = 0; k < queue.length; k++)
    for (const e of nb[queue[k]])
      if (nodes.has(e.to) && !dist.has(e.to)) {
        dist.set(e.to, dist.get(queue[k])! + 1);
        queue.push(e.to);
      }
  return queue[queue.length - 1];
}

function backboneRoot(nb: Edge[][], nodes: number[]): number {
  const set = new Set(nodes);
  const a = farthest(nb, nodes[0], set);
  return farthest(nb, a, set);
}

function isLinear(mol: Molecule, nb: Edge[][], v: number): boolean {
  if (nb[v].length !== 2) return false;
  const orders = nb[v].map((e) => mol.bonds[e.bond].order);
  return orders.includes(3) || orders.filter((o) => o === 2).length === 2;
}

function placeHex(mol: Molecule, nodes: number[], nb: Edge[][], origin: Pt): Placement {
  const place: Placement = {
    pos: mol.atoms.map(() => null),
    rings: [],
    segments: [],
    conflicts: 0,
  };
  const { pos } = place;
  const inComp = new Set(nodes);
  const systems = ringSystems(findRings(mol, nodes, nb));
  const systemOf = new Map<number, RingSystem>();
  systems.forEach((s) => s.atoms.forEach((x) => systemOf.set(x, s)));
  const done = new Set<RingSystem>();

  const free = (p: Pt, from: Pt, self: number): boolean => {
    for (let i = 0; i < pos.length; i++) {
      if (i === self || !pos[i]) continue;
      if (dist(pos[i]!, p) < MIN_FREE) return false;
    }
    return !place.segments.some(([a, b]) => {
      const pa = pos[a]!;
      const pb = pos[b]!;
      if (dist(pa, from) < 1e-6 || dist(pb, from) < 1e-6) return false;
      return segmentsCross(pa, pb, from, p);
    });
  };

  const outward = (v: number): number => {
    const mine = place.rings.filter((r) => r.atoms.includes(v));
    const cx = mine.reduce((t, r) => t + r.c.x, 0) / mine.length;
    const cy = mine.reduce((t, r) => t + r.c.y, 0) / mine.length;
    return angleOf({ x: cx, y: cy }, pos[v]!);
  };

  const addSystemSegments = (s: RingSystem) => {
    for (const ring of s.rings)
      ring.forEach((x, k) => {
        const y = ring[(k + 1) % ring.length];
        if (!place.segments.some(([p, q]) => (p === x && q === y) || (p === y && q === x)))
          place.segments.push([x, y]);
      });
  };

  const enterSystem = (s: RingSystem, entry: number | null, dir: number) => {
    done.add(s);
    placeSystem(s, place, entry, dir, origin);
    addSystemSegments(s);
    for (const v of [...s.atoms].sort((p, q) => p - q)) branch(v, outward(v), 0, true);
  };

  const options = (v: number, count: number, inAngle: number, turn: number, ring: boolean) => {
    const t = turn === 0 ? 1 : -turn;
    if (!ring && isLinear(mol, nb, v)) return [inAngle];
    const lists: number[][] = [];
    if (ring) {
      if (count === 1) lists.push([inAngle]);
      else if (count === 2) lists.push([inAngle + 60 * DEG, inAngle - 60 * DEG]);
      else lists.push([inAngle, inAngle + 90 * DEG, inAngle - 90 * DEG]);
    } else if (count === 1) lists.push([inAngle + t * 60 * DEG]);
    else if (count === 2) lists.push([inAngle + t * 60 * DEG, inAngle - t * 60 * DEG]);
    else lists.push([inAngle, inAngle + 90 * DEG, inAngle - 90 * DEG, inAngle + 180 * DEG]);
    return lists[0];
  };

  const branch = (v: number, inAngle: number, turn: number, ring: boolean) => {
    const children = nb[v]
      .filter((e) => !pos[e.to] && inComp.has(e.to))
      .map((e) => ({ e, size: subtreeSize(nb, e.to, v) }))
      .sort((p, q) => q.size - p.size || p.e.to - q.e.to);
    if (children.length === 0) return;
    const preferred = options(v, children.length, inAngle, turn, ring);
    children.forEach(({ e }, k) => {
      if (pos[e.to]) return;
      const pref = preferred[Math.min(k, preferred.length - 1)];
      const spread = [0, 60, -60, 120, -120, 90, -90, 30, -30, 180].map((d) => pref + d * DEG);
      const tries = k < preferred.length ? [pref, ...spread] : spread;
      let angle = tries.find((a) => free(step(pos[v]!, a), pos[v]!, e.to));
      if (angle === undefined) {
        place.conflicts++;
        angle = pref;
      }
      pos[e.to] = step(pos[v]!, angle);
      place.segments.push([v, e.to]);
      const delta = norm(angle - inAngle + Math.PI) - Math.PI;
      const used = delta > 1e-6 ? 1 : delta < -1e-6 ? -1 : 0;
      const s = systemOf.get(e.to);
      if (s && !done.has(s)) enterSystem(s, e.to, angle);
      else if (!s) branch(e.to, angle, used === 0 ? turn : used, false);
    });
  };

  if (systems.length > 0) {
    const first = systems[0];
    done.add(first);
    placeSystem(first, place, null, 0, origin);
    addSystemSegments(first);
    for (const v of [...first.atoms].sort((p, q) => p - q)) branch(v, outward(v), 0, true);
  } else {
    const root = backboneRoot(nb, nodes);
    pos[root] = origin;
    const next = nb[root][0];
    if (next) {
      const linear = isLinear(mol, nb, next.to);
      const angle = linear ? 0 : -30 * DEG;
      pos[next.to] = step(origin, angle);
      place.segments.push([root, next.to]);
      branch(next.to, angle, linear ? 0 : -1, false);
    }
  }
  if (nodes.some((x) => !pos[x])) throw new LayoutError('Some atoms could not be placed.');
  return place;
}

const DIRS: [number, number][] = [
  [1, 0],
  [0, -1],
  [-1, 0],
  [0, 1],
];

function placeGrid(mol: Molecule, nodes: number[], nb: Edge[][]) {
  const cells: (Pt | null)[] = mol.atoms.map(() => null);
  const taken = new Set<string>();
  const key = (p: Pt) => p.x + ',' + p.y;
  let conflicts = 0;
  const root = backboneRoot(nb, nodes);
  cells[root] = { x: 0, y: 0 };
  taken.add('0,0');
  const grow = (v: number, d: number, isRoot: boolean) => {
    const children = nb[v]
      .filter((e) => !cells[e.to])
      .map((e) => ({ e, size: subtreeSize(nb, e.to, v) }))
      .sort((p, q) => q.size - p.size || p.e.to - q.e.to);
    children.forEach(({ e }, k) => {
      const order =
        k === 0
          ? [d, d + 1, d + 3, d + 2]
          : isRoot && k === 1
            ? [d + 2, d + 1, d + 3, d]
            : [d + 1, d + 3, d, d + 2];
      const at = cells[v]!;
      let dir = order.find((x) => {
        const vec = DIRS[x % 4];
        return !taken.has(key({ x: at.x + vec[0], y: at.y + vec[1] }));
      });
      if (dir === undefined) {
        conflicts++;
        dir = order[0];
      }
      const vec = DIRS[dir % 4];
      const p = { x: at.x + vec[0], y: at.y + vec[1] };
      cells[e.to] = p;
      taken.add(key(p));
      grow(e.to, dir % 4, false);
    });
  };
  grow(root, 0, true);
  if (nodes.some((x) => !cells[x])) throw new LayoutError('Some atoms could not be placed.');
  return { cells, conflicts };
}

function gridHydrogens(
  mol: Molecule,
  nodes: number[],
  nb: Edge[][],
  cells: (Pt | null)[],
  S: number
) {
  const pos = cells.map((c) => (c ? { x: c.x * S, y: c.y * S } : null));
  const hs: DrawnHydrogen[] = [];
  let missing = 0;
  const segments = mol.bonds.filter((b) => pos[b.a] && pos[b.b]);
  const okAt = (p: Pt, owner: number) => {
    for (const q of pos) if (q && dist(q, p) < 0.99) return false;
    for (const h of hs) if (dist(h, p) < 0.99) return false;
    return !segments.some(
      (b) => b.a !== owner && b.b !== owner && pointSegment(p, pos[b.a]!, pos[b.b]!) < 0.45
    );
  };
  for (const v of nodes) {
    const need = mol.atoms[v].h;
    if (need === 0) continue;
    const here = pos[v]!;
    const blocked = new Set<number>();
    nb[v].forEach((e) => {
      const q = pos[e.to]!;
      const dx = Math.sign(q.x - here.x);
      const dy = Math.sign(q.y - here.y);
      DIRS.forEach(([x, y], i) => {
        if (x === dx && y === dy) blocked.add(i);
      });
    });
    const first = nb[v][0] ? [...blocked][0] : undefined;
    const pref = [...(first === undefined ? [] : [(first + 2) % 4]), 1, 3, 2, 0].filter(
      (x, i, arr) => arr.indexOf(x) === i && !blocked.has(x)
    );
    let placed = 0;
    for (const dir of pref) {
      if (placed === need) break;
      const p = { x: here.x + DIRS[dir][0], y: here.y + DIRS[dir][1] };
      if (!okAt(p, v)) continue;
      hs.push({ of: v, ...p });
      placed++;
    }
    missing += need - placed;
  }
  return { hs, missing, pos };
}

function fanHydrogens(
  mol: Molecule,
  nodes: number[],
  nb: Edge[][],
  pos: (Pt | null)[],
  rings: Placement['rings']
) {
  const hs: DrawnHydrogen[] = [];
  for (const v of nodes) {
    const need = mol.atoms[v].h;
    if (need === 0) continue;
    const angles = nb[v].map((e) => norm(angleOf(pos[v]!, pos[e.to]!))).sort((p, q) => p - q);
    const inward = rings.filter((r) => r.atoms.includes(v)).map((r) => norm(angleOf(pos[v]!, r.c)));
    const gaps: { from: number; gap: number }[] = [];
    if (angles.length === 0) gaps.push({ from: 0, gap: TAU });
    angles.forEach((a, i) => {
      const b = i + 1 < angles.length ? angles[i + 1] : angles[0] + TAU;
      const faces = inward.some((w) => (w >= a && w <= b) || (w + TAU >= a && w + TAU <= b));
      if (!faces) gaps.push({ from: a, gap: b - a });
    });
    if (gaps.length === 0) gaps.push({ from: angles[0], gap: TAU });
    gaps.sort((p, q) => q.gap - p.gap || p.from - q.from);
    const others = (self: Pt[]) => [
      ...pos.filter((p, i): p is Pt => p !== null && i !== v),
      ...hs,
      ...self,
    ];
    let best: Pt[] = [];
    let bestScore = -1;
    for (const { from, gap } of gaps) {
      const spots: Pt[] = [];
      for (let k = 1; k <= need; k++)
        spots.push(step(pos[v]!, from + (gap * k) / (need + 1), H_LENGTH_SKELETON));
      const score = Math.min(
        ...spots.map((p, i) =>
          Math.min(...others(spots.filter((_, j) => j !== i)).map((q) => dist(p, q)))
        )
      );
      if (score > bestScore + 1e-9) {
        best = spots;
        bestScore = score;
      }
    }
    best.forEach((p) => hs.push({ of: v, ...p }));
  }
  return hs;
}

function chargeText(charge: number) {
  if (charge === 0) return '';
  return (Math.abs(charge) > 1 ? String(Math.abs(charge)) : '') + (charge > 0 ? '+' : '-');
}

function labelFor(mol: Molecule, v: number, view: View, inRing: boolean, degree: number) {
  const a = mol.atoms[v];
  const base = a.el === '*' ? 'R' : a.el;
  const charge = chargeText(a.charge);
  const hText = a.h > 0 ? 'H' + (a.h > 1 ? a.h : '') : '';
  if (view === 'full') return base + charge;
  const plainCarbon = a.el === 'C' && a.charge === 0 && degree > 0;
  if (view === 'skeletal') return plainCarbon ? null : base + hText + charge;
  if (inRing && plainCarbon) return null;
  return base + hText + charge;
}

export function layout2d(
  input: string | Molecule,
  view: View,
  options: LayoutOptions = {}
): Layout {
  let mol = foldHydrogens(typeof input === 'string' ? parseSmiles(input) : input);
  const circle = (options.aromatic ?? 'circle') === 'circle';
  if (!circle) mol = kekulize(mol);
  const nb = neighborsOfEdges(mol);
  const pos: (Pt | null)[] = mol.atoms.map(() => null);
  const hydrogens: DrawnHydrogen[] = [];
  const rings: DrawnRing[] = [];
  const ringAtoms = new Set<number>();
  let conflicts = 0;
  let cursor = 0;

  for (const nodes of components(mol)) {
    const cyclic = findRings(mol, nodes, nb).length > 0;
    let local: (Pt | null)[];
    let localH: DrawnHydrogen[] = [];
    let localRings: Placement['rings'] = [];
    if (view !== 'skeletal' && !cyclic) {
      const grid = placeGrid(mol, nodes, nb);
      conflicts += grid.conflicts;
      if (view === 'full') {
        let best = null as ReturnType<typeof gridHydrogens> | null;
        for (const S of [2, 3, 4]) {
          best = gridHydrogens(mol, nodes, nb, grid.cells, S);
          if (best.missing === 0) break;
        }
        conflicts += best!.missing;
        local = best!.pos;
        localH = best!.hs;
      } else local = grid.cells;
    } else {
      const placed = placeHex(mol, nodes, nb, { x: 0, y: 0 });
      conflicts += placed.conflicts;
      local = placed.pos;
      localRings = placed.rings;
      if (view === 'full') localH = fanHydrogens(mol, nodes, nb, local, localRings);
    }
    const xs = [...nodes.map((v) => local[v]!.x), ...localH.map((h) => h.x)];
    const ys = [...nodes.map((v) => local[v]!.y), ...localH.map((h) => h.y)];
    const dx = cursor - Math.min(...xs);
    const dy = -Math.min(...ys);
    for (const v of nodes) pos[v] = { x: local[v]!.x + dx, y: local[v]!.y + dy };
    for (const h of localH) hydrogens.push({ of: h.of, x: h.x + dx, y: h.y + dy });
    for (const r of localRings) {
      const ringBonds = r.atoms.map((x, k) => {
        const y = r.atoms[(k + 1) % r.atoms.length];
        return mol.bonds.find((b) => (b.a === x && b.b === y) || (b.a === y && b.b === x))!;
      });
      rings.push({
        atoms: r.atoms,
        x: r.c.x + dx,
        y: r.c.y + dy,
        radius: r.r,
        circle: circle && ringBonds.every((b) => b.aromatic),
      });
      r.atoms.forEach((x) => ringAtoms.add(x));
    }
    cursor = Math.max(...xs) + dx + (view === 'condensed' ? 1.5 : 2);
  }

  const atoms: DrawnAtom[] = mol.atoms.map((a, index) => ({
    index,
    el: a.el,
    x: pos[index]!.x,
    y: pos[index]!.y,
    label: labelFor(mol, index, view, ringAtoms.has(index), nb[index].length),
  }));
  const every = [...atoms, ...hydrogens];
  const width = Math.max(0, ...every.map((p) => p.x));
  const height = Math.max(0, ...every.map((p) => p.y));
  return {
    view,
    molecule: mol,
    atoms,
    hydrogens,
    bonds: mol.bonds.map((b) => ({ a: b.a, b: b.b, order: b.order, aromatic: b.aromatic })),
    rings,
    width,
    height,
    conflicts,
  };
}

function neighborsOfEdges(mol: Molecule): Edge[][] {
  const out: Edge[][] = mol.atoms.map(() => []);
  mol.bonds.forEach((b, bi) => {
    out[b.a].push({ to: b.b, bond: bi });
    out[b.b].push({ to: b.a, bond: bi });
  });
  return out;
}

export interface LayoutIssues {
  minDistance: number;
  crossings: [number, number][];
}

export function layoutIssues(layout: Layout): LayoutIssues {
  const points: Pt[] = [...layout.atoms, ...layout.hydrogens];
  let minDistance = Infinity;
  for (let i = 0; i < points.length; i++)
    for (let j = i + 1; j < points.length; j++)
      minDistance = Math.min(minDistance, dist(points[i], points[j]));
  const segs: { a: Pt; b: Pt; ends: string[] }[] = [
    ...layout.bonds.map((b) => ({
      a: layout.atoms[b.a] as Pt,
      b: layout.atoms[b.b] as Pt,
      ends: ['a' + b.a, 'a' + b.b],
    })),
    ...layout.hydrogens.map((h, i) => ({
      a: layout.atoms[h.of] as Pt,
      b: h as Pt,
      ends: ['a' + h.of, 'h' + i],
    })),
  ];
  const crossings: [number, number][] = [];
  for (let i = 0; i < segs.length; i++)
    for (let j = i + 1; j < segs.length; j++) {
      if (segs[i].ends.some((e) => segs[j].ends.includes(e))) continue;
      if (segmentsCross(segs[i].a, segs[i].b, segs[j].a, segs[j].b)) crossings.push([i, j]);
    }
  return { minDistance, crossings };
}
