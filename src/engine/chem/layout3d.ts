import { parseSmiles, components, type Molecule } from './smiles';
import { foldHydrogens, aromatize } from './canon';
import { layout2d } from './layout2d';

export type V3 = [number, number, number];

export interface Atom3 {
  el: string;
  x: number;
  y: number;
  z: number;
  radius: number;
  of?: number;
}

export interface Bond3 {
  a: number;
  b: number;
  order: number;
  aromatic: boolean;
}

export interface Layout3 {
  molecule: Molecule;
  atoms: Atom3[];
  bonds: Bond3[];
  heavy: number;
}

export class Layout3Error extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'Layout3Error';
  }
}

export const ATOM_RADIUS: Record<string, number> = {
  H: 0.24,
  C: 0.36,
  N: 0.36,
  O: 0.36,
  F: 0.32,
  S: 0.46,
  Cl: 0.46,
  Br: 0.5,
  I: 0.55,
};
const DEFAULT_RADIUS = 0.42;

const COVALENT: Record<string, number> = {
  H: 0.31,
  C: 0.76,
  N: 0.71,
  O: 0.66,
  F: 0.57,
  S: 1.05,
  Cl: 1.02,
  Br: 1.2,
  I: 1.39,
};

const BOND_TABLE: Record<string, number> = {
  'C-H-1': 1.09,
  'H-O-1': 0.96,
  'H-N-1': 1.01,
  'H-S-1': 1.34,
  'C-C-1': 1.54,
  'C-C-2': 1.34,
  'C-C-3': 1.2,
  'C-C-1.5': 1.4,
  'C-O-1': 1.43,
  'C-O-2': 1.21,
  'C-N-1': 1.47,
  'C-N-2': 1.28,
  'C-N-3': 1.16,
  'C-N-1.5': 1.34,
  'C-F-1': 1.35,
  'C-Cl-1': 1.77,
  'C-Br-1': 1.94,
  'C-I-1': 2.14,
  'C-S-1': 1.82,
  'N-O-1': 1.4,
  'N-O-2': 1.22,
  'O-S-1': 1.58,
  'O-S-2': 1.43,
  'O-O-1': 1.48,
};

const TETRAHEDRAL = 109.47;
const WATER = 105;
const DEG = Math.PI / 180;

export function bondLength(a: string, b: string, order: number): number {
  const [p, q] = [a, b].sort((x, y) => (x === 'H' ? -1 : y === 'H' ? 1 : x < y ? -1 : 1));
  const direct = BOND_TABLE[`${p}-${q}-${order}`] ?? BOND_TABLE[`${q}-${p}-${order}`];
  if (direct !== undefined) return direct;
  const radii = (COVALENT[a] ?? 0.9) + (COVALENT[b] ?? 0.9);
  return radii - (order > 1 ? 0.1 * (Math.min(order, 3) - 1) * 2 : 0);
}

const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const mul = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V3, b: V3): V3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const len = (a: V3) => Math.hypot(a[0], a[1], a[2]);
const unit = (a: V3): V3 => {
  const l = len(a);
  return l === 0 ? [1, 0, 0] : mul(a, 1 / l);
};

function perpendicular(axis: V3): V3 {
  const pick: V3 = Math.abs(axis[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
  return unit(sub(pick, mul(axis, dot(pick, axis))));
}

function perpendicularPart(v: V3, axis: V3): V3 | null {
  const p = sub(v, mul(axis, dot(v, axis)));
  return len(p) < 1e-6 ? null : unit(p);
}

const TET_ROOT: V3[] = (() => {
  const r = Math.sqrt(8) / 3;
  return [
    [0, 1, 0],
    ...[0, 120, 240].map((d) => {
      const t = (d + 30) * DEG;
      return [r * Math.cos(t), -1 / 3, r * Math.sin(t)] as V3;
    }),
  ];
})();

const VALENCE_ELECTRONS: Record<string, number> = {
  H: 1,
  C: 4,
  N: 5,
  O: 6,
  S: 6,
  F: 7,
  Cl: 7,
  Br: 7,
  I: 7,
};

type Kind = 'linear' | 'planar' | 'tetra';

function kindOf(mol: Molecule, v: number, sigma: number): Kind {
  const a = mol.atoms[v];
  if (a.aromatic) return 'planar';
  let order = 0;
  for (const b of mol.bonds) if (b.a === v || b.b === v) order += b.order;
  const ve = VALENCE_ELECTRONS[a.el];
  if (ve === undefined) return sigma <= 2 ? 'linear' : sigma === 3 ? 'planar' : 'tetra';
  const lone = Math.max(0, Math.floor((ve - a.charge - order - a.h) / 2));
  const domains = sigma + lone;
  if (domains <= 2) return 'linear';
  if (domains === 3) return 'planar';
  return 'tetra';
}

interface Node {
  el: string;
  of?: number;
}

interface Edge {
  to: number;
  order: number;
  aromatic: boolean;
}

interface System {
  atoms: number[];
  rings: number[][];
  local: Map<number, V3>;
  side: number;
}

const mean = (points: V3[]): V3 =>
  mul(
    points.reduce<V3>((t, p) => add(t, p), [0, 0, 0]),
    1 / points.length
  );

function centerOf(s: System, atom: number, at: (x: number) => V3): V3 {
  const mine = s.rings.filter((r) => r.includes(atom));
  return mean(mine.map((r) => mean(r.map(at))));
}

function placeComponent(
  mol: Molecule,
  nodes: Node[],
  adj: Edge[][],
  nodeSet: number[],
  systems: System[]
): (V3 | null)[] {
  const pos: (V3 | null)[] = nodes.map(() => null);
  const heavy = mol.atoms.length;
  const kind = (v: number): Kind => (v < heavy ? kindOf(mol, v, adj[v].length) : 'tetra');
  const systemOf = new Map<number, System>();
  systems.forEach((s) => s.atoms.forEach((x) => systemOf.set(x, s)));
  const placedSystems = new Set<System>();

  const sizeBeyond = (from: number, via: number): number => {
    const seen = new Set([from, via]);
    const queue = [from];
    for (let k = 0; k < queue.length; k++)
      for (const e of adj[queue[k]])
        if (!seen.has(e.to)) {
          seen.add(e.to);
          queue.push(e.to);
        }
    return queue.length;
  };

  const unplacedChildren = (v: number): Edge[] =>
    adj[v]
      .filter((e) => !pos[e.to])
      .map((e) => ({ e, h: nodes[e.to].el === 'H' ? 1 : 0, size: sizeBeyond(e.to, v) }))
      .sort((p, q) => p.h - q.h || q.size - p.size || p.e.to - q.e.to)
      .map((x) => x.e);

  const put = (v: number, e: Edge, dir: V3) => {
    pos[e.to] = add(pos[v]!, mul(unit(dir), bondLength(nodes[v].el, nodes[e.to].el, e.order)));
  };

  const isWater = (v: number) =>
    nodes[v].el === 'O' && adj[v].length === 2 && adj[v].every((e) => nodes[e.to].el === 'H');

  const place = (v: number, parent: number | null) => {
    const kids = unplacedChildren(v);
    if (kids.length === 0) return;
    const k = kind(v);
    if (parent === null) {
      const water = isWater(v);
      const half = (WATER / 2) * DEG;
      const dirs: V3[] =
        k === 'linear'
          ? [
              [1, 0, 0],
              [-1, 0, 0],
            ]
          : k === 'planar'
            ? [0, 120, 240].map((d) => [Math.cos(d * DEG), 0, Math.sin(d * DEG)] as V3)
            : water
              ? [
                  [Math.sin(half), -Math.cos(half), 0],
                  [-Math.sin(half), -Math.cos(half), 0],
                ]
              : TET_ROOT;
      kids.forEach((e, i) => put(v, e, dirs[i]));
    } else {
      const axis = unit(sub(pos[parent]!, pos[v]!));
      let ref: V3 | null = null;
      for (const e of adj[parent]) {
        if (e.to === v || !pos[e.to]) continue;
        ref = perpendicularPart(sub(pos[e.to]!, pos[parent]!), axis);
        if (ref) break;
      }
      ref = ref ?? perpendicular(axis);
      const side = cross(axis, ref);
      const polar = (k === 'linear' ? 180 : k === 'planar' ? 120 : TETRAHEDRAL) * DEG;
      const azimuths = k === 'planar' ? [180, 0] : k === 'tetra' ? [180, 300, 60] : [180];
      kids.forEach((e, i) => {
        const az = azimuths[i] * DEG;
        put(
          v,
          e,
          add(
            mul(axis, Math.cos(polar)),
            mul(add(mul(ref!, Math.cos(az)), mul(side, Math.sin(az))), Math.sin(polar))
          )
        );
      });
    }
    for (const e of kids) enter(e.to, v);
  };

  const placeSystem = (s: System, entry: number | null, from: number | null) => {
    placedSystems.add(s);
    const at = (x: number) => s.local.get(x)!;
    let world: (a: number) => V3;
    if (entry === null || from === null) {
      const origin = mean(s.atoms.map(at));
      world = (a) => mul(sub(at(a), origin), s.side);
    } else {
      const d = unit(sub(pos[entry]!, pos[from]!));
      let refDir: V3 | null = null;
      for (const e of adj[from]) {
        if (e.to === entry || !pos[e.to]) continue;
        refDir = perpendicularPart(sub(pos[e.to]!, pos[from]!), d);
        if (refDir) break;
      }
      const e1 = mul(d, -1);
      const e3 = unit(cross(d, refDir ?? perpendicular(d)));
      const e2 = cross(e3, e1);
      const u = unit(sub(at(entry), centerOf(s, entry, at)));
      const w = cross([0, 0, 1], u);
      const base = pos[entry]!;
      world = (a) => {
        const q = sub(at(a), at(entry));
        return add(base, add(mul(e1, dot(q, u) * s.side), mul(e2, dot(q, w) * s.side)));
      };
    }
    for (const a of s.atoms) if (!pos[a]) pos[a] = world(a);
    const [p0, p1, p2] = s.rings[0].map((a) => pos[a]!);
    const normal = unit(cross(sub(p1, p0), sub(p2, p0)));
    const sorted = [...s.atoms].sort((p, q) => p - q);
    for (const a of sorted) {
      const kids = unplacedChildren(a);
      if (kids.length === 0) continue;
      const out = unit(
        sub(
          pos[a]!,
          centerOf(s, a, (x) => pos[x]!)
        )
      );
      if (kind(a) === 'planar') kids.forEach((e) => put(a, e, out));
      else {
        const half = (TETRAHEDRAL / 2) * DEG;
        kids.forEach((e, i) =>
          put(a, e, add(mul(out, Math.cos(half)), mul(normal, (i === 0 ? 1 : -1) * Math.sin(half))))
        );
      }
    }
    for (const a of sorted) for (const e of adj[a]) if (!s.atoms.includes(e.to)) enter(e.to, a);
  };

  const enter = (v: number, from: number) => {
    const s = systemOf.get(v);
    if (!s) place(v, from);
    else if (!placedSystems.has(s)) placeSystem(s, v, from);
  };

  const ringAtom = nodeSet.find((x) => systemOf.has(x));
  if (ringAtom !== undefined) placeSystem(systemOf.get(ringAtom)!, null, null);
  else {
    pos[nodeSet[0]] = [0, 0, 0];
    place(nodeSet[0], null);
  }
  if (nodeSet.some((x) => !pos[x])) throw new Layout3Error('Some atoms could not be placed.');
  return pos;
}

function rotateAbout(p: V3, origin: V3, axis: V3, angle: number): V3 {
  const v = sub(p, origin);
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  const rotated = add(add(mul(v, c), mul(cross(axis, v), s)), mul(axis, dot(axis, v) * (1 - c)));
  return add(origin, rotated);
}

function relax(molRef: Molecule, pos: V3[], nodes: Node[], adj: Edge[][], nodeSet: number[]) {
  const heavy = molRef.atoms.length;
  const inSet = new Set(nodeSet);
  const near = new Set<string>();
  for (const v of nodeSet) {
    for (const e of adj[v]) {
      near.add(v + ',' + e.to);
      for (const f of adj[e.to]) near.add(v + ',' + f.to);
    }
  }
  const side = (from: number, blocked: number): Set<number> | null => {
    const seen = new Set([from]);
    const queue = [from];
    for (let k = 0; k < queue.length; k++)
      for (const e of adj[queue[k]]) {
        if (queue[k] === from && e.to === blocked) continue;
        if (e.to === blocked) return null;
        if (!seen.has(e.to)) {
          seen.add(e.to);
          queue.push(e.to);
        }
      }
    return seen;
  };
  const penalty = (moving: Set<number>) => {
    let total = 0;
    for (const i of moving)
      for (const j of nodeSet) {
        if (moving.has(j) || near.has(i + ',' + j)) continue;
        const target = nodes[i].el === 'H' || nodes[j].el === 'H' ? 2.2 : 2.8;
        const d = len(sub(pos[i], pos[j]));
        if (d < target) total += (target - d) ** 2;
      }
    return total;
  };
  for (let sweep = 0; sweep < 8; sweep++) {
    for (const a of nodeSet) {
      for (const e of adj[a]) {
        const b = e.to;
        if (!inSet.has(b) || a > b || e.order !== 1 || e.aromatic) continue;
        if (nodes[a].el === 'H' || nodes[b].el === 'H') continue;
        const sa = side(b, a);
        if (!sa) continue;
        const sb = side(a, b);
        const moving = sa.size <= (sb?.size ?? Infinity) ? sa : sb!;
        const pivot = moving === sa ? b : a;
        const anchor = pivot === b ? a : b;
        const axis = unit(sub(pos[pivot], pos[anchor]));
        const planar =
          a < heavy && b < heavy && adj[a].length + adj[b].length > 0 && isPlanarEnds(a, b);
        const options = planar ? [0, 180, 90, 270] : [0, 120, 240];
        const before = new Map([...moving].map((i) => [i, pos[i]]));
        let best = 0;
        let bestScore = Infinity;
        for (const deg of options) {
          for (const i of moving)
            pos[i] = rotateAbout(before.get(i)!, pos[anchor], axis, deg * DEG);
          const score = penalty(moving) + (deg === 90 || deg === 270 ? 0.4 : 0);
          if (score < bestScore - 1e-9) {
            bestScore = score;
            best = deg;
          }
        }
        for (const i of moving) pos[i] = rotateAbout(before.get(i)!, pos[anchor], axis, best * DEG);
      }
    }
  }

  function isPlanarEnds(a: number, b: number) {
    return (
      kindOf(molRef, a, adj[a].length) === 'planar' && kindOf(molRef, b, adj[b].length) === 'planar'
    );
  }
}

function buildSystems(mol: Molecule): System[] {
  const flat = layout2d(mol, 'skeletal');
  const groups: { atoms: Set<number>; rings: number[][] }[] = [];
  for (const ring of flat.rings) {
    const touching = groups.filter((g) => ring.atoms.some((x) => g.atoms.has(x)));
    const merged = { atoms: new Set(ring.atoms), rings: [ring.atoms] };
    for (const g of touching) {
      g.atoms.forEach((x) => merged.atoms.add(x));
      merged.rings.push(...g.rings);
      groups.splice(groups.indexOf(g), 1);
    }
    groups.push(merged);
  }
  return groups.map((g) => {
    const atoms = [...g.atoms].sort((p, q) => p - q);
    const local = new Map(atoms.map((a) => [a, [flat.atoms[a].x, -flat.atoms[a].y, 0] as V3]));
    const lengths = g.rings.flatMap((r) =>
      r.map((x, k) => {
        const y = r[(k + 1) % r.length];
        const b = mol.bonds.find((q) => (q.a === x && q.b === y) || (q.a === y && q.b === x))!;
        return bondLength(mol.atoms[x].el, mol.atoms[y].el, b.order);
      })
    );
    return {
      atoms,
      rings: g.rings,
      local,
      side: lengths.reduce((t, x) => t + x, 0) / lengths.length,
    };
  });
}

export function layout3d(input: string | Molecule): Layout3 {
  const mol = aromatize(foldHydrogens(typeof input === 'string' ? parseSmiles(input) : input));
  const nodes: Node[] = mol.atoms.map((a) => ({ el: a.el }));
  mol.atoms.forEach((a, i) => {
    for (let k = 0; k < a.h; k++) nodes.push({ el: 'H', of: i });
  });
  const adj: Edge[][] = nodes.map(() => []);
  const bonds: Bond3[] = [];
  const link = (a: number, b: number, order: number, aromatic: boolean) => {
    adj[a].push({ to: b, order, aromatic });
    adj[b].push({ to: a, order, aromatic });
    bonds.push({ a, b, order, aromatic });
  };
  mol.bonds.forEach((b) => link(b.a, b.b, b.order, b.aromatic));
  nodes.forEach((n, i) => {
    if (n.of !== undefined) link(n.of, i, 1, false);
  });

  const systems = buildSystems(mol);
  const out: V3[] = nodes.map(() => [0, 0, 0]);
  let cursor = 0;
  for (const comp of components(mol)) {
    const nodeSet = [
      ...comp,
      ...nodes.flatMap((n, i) => (n.of !== undefined && comp.includes(n.of) ? [i] : [])),
    ];
    const mine = systems.filter((s) => comp.includes(s.atoms[0]));
    const pos = placeComponent(mol, nodes, adj, nodeSet, mine);
    relax(mol, pos as V3[], nodes, adj, nodeSet);
    const xs = nodeSet.map((i) => pos[i]![0]);
    const shift = cursor - Math.min(...xs);
    nodeSet.forEach((i) => (out[i] = [pos[i]![0] + shift, pos[i]![1], pos[i]![2]]));
    cursor = Math.max(...xs) + shift + 2.5;
  }
  const centre = mean(out);
  return {
    molecule: mol,
    heavy: mol.atoms.length,
    bonds,
    atoms: nodes.map((n, i) => {
      const p = sub(out[i], centre);
      return {
        el: n.el,
        x: p[0],
        y: p[1],
        z: p[2],
        radius: ATOM_RADIUS[n.el] ?? DEFAULT_RADIUS,
        ...(n.of !== undefined ? { of: n.of } : {}),
      };
    }),
  };
}

export const position = (a: Atom3): V3 => [a.x, a.y, a.z];

export function boundingRadius(l: Layout3): number {
  return Math.max(0, ...l.atoms.map((a) => Math.hypot(a.x, a.y, a.z) + a.radius));
}
