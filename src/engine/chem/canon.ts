import { parseSmiles, components, neighborsOf, implicitHydrogens, type Molecule } from './smiles';

const LEAF_BUDGET = 50000;
const ORGANIC = new Set(['C', 'N', 'O', 'S', 'F', 'Cl', 'Br', 'I']);

export function foldHydrogens(mol: Molecule): Molecule {
  const nb = neighborsOf(mol);
  const drop = new Set<number>();
  const extra = mol.atoms.map(() => 0);
  mol.atoms.forEach((a, i) => {
    if (a.el !== 'H' || a.charge !== 0 || nb[i].length !== 1) return;
    const to = nb[i][0];
    if (mol.atoms[to].el === 'H' || mol.atoms[to].el === '*') return;
    drop.add(i);
    extra[to]++;
  });
  const map = new Map<number, number>();
  const atoms = mol.atoms
    .filter((_, i) => !drop.has(i))
    .map((a, k) => {
      const old = mol.atoms.indexOf(a);
      map.set(old, k);
      return { ...a, h: a.h + extra[old] };
    });
  const bonds = mol.bonds
    .filter((b) => !drop.has(b.a) && !drop.has(b.b))
    .map((b) => ({ ...b, a: map.get(b.a)!, b: map.get(b.b)! }));
  return { atoms, bonds };
}

function sixRings(mol: Molecule): number[][] {
  const nb = neighborsOf(mol);
  const rings: number[][] = [];
  const walk = (path: number[]) => {
    const last = path[path.length - 1];
    if (path.length === 6) {
      if (nb[last].includes(path[0]) && path[1] < last) rings.push([...path]);
      return;
    }
    for (const y of nb[last])
      if (y > path[0] && !path.includes(y)) {
        path.push(y);
        walk(path);
        path.pop();
      }
  };
  mol.atoms.forEach((_, s) => walk([s]));
  return rings;
}

export function aromatize(mol: Molecule): Molecule {
  const atoms = mol.atoms.map((a) => ({ ...a }));
  const bonds = mol.bonds.map((b) => ({ ...b }));
  const find = (x: number, y: number) =>
    bonds.find((b) => (b.a === x && b.b === y) || (b.a === y && b.b === x))!;
  for (const ring of sixRings(mol)) {
    const ok = ring.every((i) => {
      const a = mol.atoms[i];
      return a.el === 'C' || (a.el === 'N' && a.charge === 0 && a.h === 0);
    });
    if (!ok) continue;
    const orders = ring.map((x, k) => find(x, ring[(k + 1) % 6]));
    const doubles = orders.map((b) => b.order === 2 && !b.aromatic);
    const singles = orders.map((b) => b.order === 1 && !b.aromatic);
    const alternates = ring.every((_, k) => doubles[k] !== doubles[(k + 1) % 6]);
    if (!alternates || !orders.every((_, k) => doubles[k] || singles[k])) continue;
    ring.forEach((i) => (atoms[i].aromatic = true));
    orders.forEach((b) => {
      b.aromatic = true;
      b.order = 1.5;
    });
  }
  return { atoms, bonds };
}

function bondKey(mol: Molecule, bi: number): string {
  const b = mol.bonds[bi];
  if (b.aromatic) return 'a';
  return String(b.order);
}

function bondToken(mol: Molecule, bi: number): string {
  const b = mol.bonds[bi];
  if (b.aromatic) return '';
  if (b.order === 2) return '=';
  if (b.order === 3) return '#';
  return mol.atoms[b.a].aromatic && mol.atoms[b.b].aromatic ? '-' : '';
}

function rankKeys(keys: string[]): number[] {
  const sorted = [...new Set(keys)].sort();
  const at = new Map(sorted.map((k, i) => [k, i]));
  return keys.map((k) => at.get(k)!);
}

function atomText(mol: Molecule, i: number): string {
  const a = mol.atoms[i];
  const letter = a.aromatic ? a.el.toLowerCase() : a.el;
  if (a.el === '*' && a.charge === 0 && a.h === 0) return '*';
  const plain = ORGANIC.has(a.el) && a.charge === 0 && implicitHydrogens(mol, i) === a.h;
  if (plain) return letter;
  let out = '[' + letter;
  if (a.h > 0) out += 'H' + (a.h > 1 ? a.h : '');
  if (a.charge !== 0)
    out += (a.charge > 0 ? '+' : '-') + (Math.abs(a.charge) > 1 ? Math.abs(a.charge) : '');
  return out + ']';
}

function write(mol: Molecule, nb: { to: number; bond: number }[][], rank: number[]): string {
  const n = mol.atoms.length;
  const order = nb.map((list) => [...list].sort((p, q) => rank[p.to] - rank[q.to]));
  const visited = new Array<boolean>(n).fill(false);
  const children: { to: number; bond: number }[][] = mol.atoms.map(() => []);
  const closures: { other: number; bond: number; opens: boolean }[][] = mol.atoms.map(() => []);
  const used = new Set<number>();
  const dfs = (u: number, via: number) => {
    visited[u] = true;
    for (const e of order[u]) {
      if (e.bond === via || used.has(e.bond)) continue;
      used.add(e.bond);
      if (visited[e.to]) {
        closures[u].push({ other: e.to, bond: e.bond, opens: false });
        closures[e.to].push({ other: u, bond: e.bond, opens: true });
      } else {
        children[u].push(e);
        dfs(e.to, e.bond);
      }
    }
  };
  let start = 0;
  for (let i = 1; i < n; i++) if (rank[i] < rank[start]) start = i;
  dfs(start, -1);

  const digitOf = new Map<number, number>();
  const free = new Set<number>();
  let top = 0;
  const digitText = (d: number) => (d > 9 ? '%' + String(d).padStart(2, '0') : String(d));
  const emit = (u: number): string => {
    let out = atomText(mol, u);
    const here = [...closures[u]].sort((p, q) => rank[p.other] - rank[q.other]);
    const release: number[] = [];
    for (const c of here) {
      if (c.opens) {
        const d = free.size > 0 ? Math.min(...free) : ++top;
        free.delete(d);
        digitOf.set(c.bond, d);
        out += bondToken(mol, c.bond) + digitText(d);
      } else {
        const d = digitOf.get(c.bond)!;
        out += digitText(d);
        release.push(d);
      }
    }
    release.forEach((d) => free.add(d));
    children[u].forEach((e, k) => {
      const part = bondToken(mol, e.bond) + emit(e.to);
      out += k < children[u].length - 1 ? '(' + part + ')' : part;
    });
    return out;
  };
  return emit(start);
}

function canonicalComponent(mol: Molecule, nodes: number[]): string {
  const local = new Map(nodes.map((g, k) => [g, k]));
  const atoms = nodes.map((g) => mol.atoms[g]);
  const bonds = mol.bonds
    .filter((b) => local.has(b.a))
    .map((b) => ({ ...b, a: local.get(b.a)!, b: local.get(b.b)! }));
  const sub: Molecule = { atoms, bonds };
  const nb = atoms.map(() => [] as { to: number; bond: number }[]);
  bonds.forEach((b, bi) => {
    nb[b.a].push({ to: b.b, bond: bi });
    nb[b.b].push({ to: b.a, bond: bi });
  });
  const keys = bonds.map((_, bi) => bondKey(sub, bi));

  const refine = (start: number[]): number[] => {
    let ranks = start;
    let count = new Set(ranks).size;
    for (;;) {
      const next = rankKeys(
        ranks.map(
          (r, i) =>
            r +
            ':' +
            nb[i]
              .map((e) => keys[e.bond] + '/' + ranks[e.to])
              .sort()
              .join(',')
        )
      );
      const nextCount = new Set(next).size;
      ranks = next;
      if (nextCount === count) return ranks;
      count = nextCount;
    }
  };

  let best: string | null = null;
  let leaves = 0;
  const search = (ranks: number[]) => {
    if (leaves >= LEAF_BUDGET) return;
    const size = new Map<number, number>();
    ranks.forEach((r) => size.set(r, (size.get(r) ?? 0) + 1));
    const tied = [...size.entries()].filter(([, c]) => c > 1).map(([r]) => r);
    if (tied.length === 0) {
      leaves++;
      const text = write(sub, nb, ranks);
      if (best === null || text < best) best = text;
      return;
    }
    const target = Math.min(...tied);
    ranks.forEach((r, m) => {
      if (r !== target) return;
      search(refine(ranks.map((x, i) => (i === m ? 2 * x : 2 * x + 1))));
    });
  };
  const start = rankKeys(
    atoms.map((a, i) => `${a.el}|${a.charge}|${a.h}|${a.aromatic ? 1 : 0}|${nb[i].length}`)
  );
  search(refine(start));
  return best!;
}

export function canonicalSmiles(input: string | Molecule): string {
  const raw = typeof input === 'string' ? parseSmiles(input) : input;
  const mol = aromatize(foldHydrogens(raw));
  return components(mol)
    .map((nodes) => canonicalComponent(mol, nodes))
    .sort()
    .join('.');
}

export function sameMolecule(a: string | Molecule, b: string | Molecule): boolean {
  return canonicalSmiles(a) === canonicalSmiles(b);
}

const treeCache = new Map<number, Molecule[]>();

function carbonTree(edges: [number, number][], n: number): Molecule {
  const degree = new Array<number>(n).fill(0);
  edges.forEach(([a, b]) => {
    degree[a]++;
    degree[b]++;
  });
  return {
    atoms: degree.map((d) => ({
      el: 'C',
      charge: 0,
      h: 4 - d,
      aromatic: false,
      bracket: false,
      col: 0,
    })),
    bonds: edges.map(([a, b]) => ({ a, b, order: 1, aromatic: false })),
  };
}

function treeEdges(n: number): [number, number][][] {
  let level: [number, number][][] = [[]];
  for (let size = 1; size < n; size++) {
    const seen = new Map<string, [number, number][]>();
    for (const edges of level) {
      const degree = new Array<number>(size).fill(0);
      edges.forEach(([a, b]) => {
        degree[a]++;
        degree[b]++;
      });
      for (let at = 0; at < size; at++) {
        if (degree[at] >= 4) continue;
        const grown: [number, number][] = [...edges, [at, size]];
        const key = canonicalSmiles(carbonTree(grown, size + 1));
        if (!seen.has(key)) seen.set(key, grown);
      }
    }
    level = [...seen.values()];
  }
  return level;
}

function trees(n: number): Molecule[] {
  if (!treeCache.has(n))
    treeCache.set(
      n,
      treeEdges(n).map((e) => carbonTree(e, n))
    );
  return treeCache.get(n)!;
}

export function alkaneIsomers(n: number): string[] {
  if (!Number.isInteger(n) || n < 1 || n > 12) throw new RangeError('n must be 1 to 12.');
  return trees(n)
    .map((m) => canonicalSmiles(m))
    .sort();
}

export function alkeneIsomers(n: number): string[] {
  if (!Number.isInteger(n) || n < 2 || n > 12) throw new RangeError('n must be 2 to 12.');
  const out = new Set<string>();
  for (const tree of trees(n)) {
    const degree = tree.atoms.map((a) => 4 - a.h);
    tree.bonds.forEach((b, bi) => {
      if (degree[b.a] > 3 || degree[b.b] > 3) return;
      const atoms = tree.atoms.map((a, i) =>
        i === b.a || i === b.b ? { ...a, h: a.h - 1 } : { ...a }
      );
      const bonds = tree.bonds.map((x, i) => (i === bi ? { ...x, order: 2 } : { ...x }));
      out.add(canonicalSmiles({ atoms, bonds }));
    });
  }
  return [...out].sort();
}
