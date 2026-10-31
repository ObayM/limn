import { neighborsOf, components, type Molecule } from './smiles';

export const ATOMIC_MASS: Record<string, number> = {
  H: 1,
  Li: 7,
  B: 11,
  C: 12,
  N: 14,
  O: 16,
  F: 19,
  Na: 23,
  Mg: 24,
  Al: 27,
  Si: 28,
  P: 31,
  S: 32,
  Cl: 35.5,
  K: 39,
  Ca: 40,
  Mn: 55,
  Fe: 56,
  Cu: 63.5,
  Zn: 65,
  Br: 80,
  Ag: 108,
  I: 127,
  Sn: 119,
  Pb: 207,
};

export function elementCounts(mol: Molecule): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const a of mol.atoms) {
    counts[a.el] = (counts[a.el] ?? 0) + 1;
    if (a.h > 0) counts.H = (counts.H ?? 0) + a.h;
  }
  return counts;
}

function hillOrder(counts: Record<string, number>): string[] {
  const symbols = Object.keys(counts).map((s) => (s === '*' ? 'R' : s));
  const rest = symbols.filter((s) => s !== 'C' && s !== 'H' && s !== 'R').sort();
  const tail = symbols.includes('R') ? ['R'] : [];
  if (symbols.includes('C'))
    return ['C', ...(symbols.includes('H') ? ['H'] : []), ...rest, ...tail];
  return [...rest, ...(symbols.includes('H') ? ['H'] : [])].sort().concat(tail);
}

export function molecularFormula(mol: Molecule): string {
  const counts = elementCounts(mol);
  const byLabel: Record<string, number> = {};
  for (const [el, n] of Object.entries(counts)) byLabel[el === '*' ? 'R' : el] = n;
  let out = hillOrder(counts)
    .map((s) => s + (byLabel[s] > 1 ? byLabel[s] : ''))
    .join('');
  const charge = mol.atoms.reduce((t, a) => t + a.charge, 0);
  if (charge !== 0)
    out += (Math.abs(charge) > 1 ? Math.abs(charge) : '') + (charge > 0 ? '+' : '-');
  return out;
}

export function molarMass(mol: Molecule): number | null {
  let total = 0;
  for (const [el, n] of Object.entries(elementCounts(mol))) {
    const mass = ATOMIC_MASS[el];
    if (mass === undefined) return null;
    total += mass * n;
  }
  return Math.round(total * 100) / 100;
}

interface Node {
  label: string;
  rSide?: number;
  carbons: number;
  edges: { to: number; order: number }[];
}

const HETERO_LABEL = (el: string, h: number) => el + (h > 0 ? 'H' + (h > 1 ? h : '') : '');
const CONDENSABLE = new Set(['C', 'O', 'N', 'S', 'F', 'Cl', 'Br', 'I']);

function buildNodes(mol: Molecule): Node[] | null {
  if (mol.atoms.length === 0) return null;
  if (components(mol).length !== 1) return null;
  if (mol.bonds.length !== mol.atoms.length - 1) return null;
  for (const a of mol.atoms)
    if (!CONDENSABLE.has(a.el) || a.charge !== 0 || a.aromatic) return null;
  if (mol.bonds.some((b) => b.aromatic)) return null;
  const nb = neighborsOf(mol);
  const orderOf = (a: number, b: number) =>
    mol.bonds.find((x) => (x.a === a && x.b === b) || (x.a === b && x.b === a))!.order;
  const owner = new Map<number, number>();
  const labels = new Map<number, string>();
  const rAtom = new Map<number, number>();
  mol.atoms.forEach((atom, c) => {
    if (atom.el !== 'C') return;
    const leafO = (y: number) => mol.atoms[y].el === 'O' && nb[y].length === 1;
    const doubleO = nb[c].filter((y) => leafO(y) && orderOf(c, y) === 2);
    if (doubleO.length !== 1) return;
    const rest = nb[c].filter((y) => y !== doubleO[0]);
    const carbons = rest.filter((y) => mol.atoms[y].el === 'C');
    const oxygens = rest.filter((y) => mol.atoms[y].el === 'O' && orderOf(c, y) === 1);
    if (rest.length !== carbons.length + oxygens.length) return;
    const hasR = carbons.length === 1;
    if (oxygens.length === 0) {
      if (!hasR || atom.h !== 1) return;
      owner.set(doubleO[0], c);
      labels.set(c, 'CHO');
      return;
    }
    if (oxygens.length !== 1 || hasR === (atom.h === 1)) return;
    const o = oxygens[0];
    const lead = atom.h === 1 ? 'H' : '';
    if (leafO(o) && mol.atoms[o].h === 1) {
      owner.set(o, c);
      labels.set(c, lead + 'COOH');
    } else if (nb[o].length === 2 && mol.atoms[o].h === 0) {
      owner.set(o, c);
      labels.set(c, lead + 'COO');
      rAtom.set(c, hasR ? carbons[0] : -1);
    } else return;
    owner.set(doubleO[0], c);
  });
  const ids = new Map<number, number>();
  const nodes: Node[] = [];
  mol.atoms.forEach((a, i) => {
    if (owner.has(i)) return;
    ids.set(i, nodes.length);
    nodes.push({
      label: labels.get(i) ?? HETERO_LABEL(a.el, a.h),
      carbons: a.el === 'C' ? 1 : 0,
      edges: [],
    });
  });
  for (const [c, r] of rAtom) nodes[ids.get(c)!].rSide = r < 0 ? -1 : ids.get(r)!;
  const nodeOf = (i: number): number => {
    const o = owner.get(i);
    return ids.get(o ?? i)!;
  };
  for (const b of mol.bonds) {
    const x = nodeOf(b.a);
    const y = nodeOf(b.b);
    if (x === y) continue;
    nodes[x].edges.push({ to: y, order: b.order });
    nodes[y].edges.push({ to: x, order: b.order });
  }
  return nodes;
}

const BOND_PREFIX = ['', '', '=', '#'];
const prefix = (order: number) => BOND_PREFIX[order] ?? '';

function groupBranches(parts: { text: string; size: number }[]): string {
  parts.sort((a, b) => a.size - b.size || (a.text < b.text ? -1 : a.text > b.text ? 1 : 0));
  const out: string[] = [];
  for (let i = 0; i < parts.length; ) {
    let j = i;
    while (j < parts.length && parts[j].text === parts[i].text) j++;
    out.push(`(${parts[i].text})${j - i > 1 ? j - i : ''}`);
    i = j;
  }
  return out.join('');
}

const REVERSED: Record<string, string> = { COO: 'OOC', HCOO: 'OOCH' };

function labelAt(node: Node, prev: number | undefined, atEnd: boolean): string {
  if (node.rSide === undefined) return node.label;
  const reversed =
    node.rSide >= 0 ? prev !== undefined && prev !== node.rSide : atEnd && prev !== undefined;
  return reversed ? REVERSED[node.label] : node.label;
}

function subtree(nodes: Node[], at: number, from: number): { text: string; size: number } {
  const kids = nodes[at].edges.filter((e) => e.to !== from);
  const rendered = kids.map((e) => ({ ...subtree(nodes, e.to, at), order: e.order }));
  const size = 1 + rendered.reduce((t, r) => t + r.size, 0);
  const label = labelAt(nodes[at], from, rendered.length === 0);
  if (rendered.length === 0) return { text: label, size };
  if (rendered.length === 1) {
    const r = rendered[0];
    return { text: `${label}${r.order > 1 ? prefix(r.order) : '-'}${r.text}`, size };
  }
  return {
    text:
      label +
      groupBranches(rendered.map((r) => ({ text: prefix(r.order) + r.text, size: r.size }))),
    size,
  };
}

const LEADING: Record<string, string> = { OH: 'HO', NH2: 'H2N', COOH: 'HOOC' };

function writePath(nodes: Node[], path: number[], fold: boolean): string | null {
  const last = path.length - 1;
  const folded =
    fold && last > 0 && nodes[path[last]].label === 'CH3' && nodes[path[last]].edges.length === 1;
  const body = folded ? path.slice(0, last) : path;
  let out = '';
  let usedFold = false;
  body.forEach((n, i) => {
    const off = nodes[n].edges.filter((e) => e.to !== path[i - 1] && e.to !== path[i + 1]);
    const parts = off.map((e) => {
      const s = subtree(nodes, e.to, n);
      return { text: prefix(e.order) + s.text, size: s.size };
    });
    if (folded && i === body.length - 1) {
      usedFold = parts.some((p) => p.text === 'CH3');
      parts.push({ text: 'CH3', size: 1 });
    }
    if (i > 0) {
      const order = nodes[n].edges.find((e) => e.to === path[i - 1])!.order;
      out += order > 1 ? prefix(order) : '-';
    }
    const atEnd = i === last && !folded;
    const base = labelAt(nodes[n], path[i - 1], atEnd);
    const label = i === 0 && body.length > 1 ? (LEADING[base] ?? base) : base;
    out += label + groupBranches(parts);
  });
  return folded && !usedFold ? null : out;
}

export function condensedForms(mol: Molecule): string[] {
  const nodes = buildNodes(mol);
  if (!nodes) return [];
  if (nodes.length === 1) return [writePath(nodes, [0], false)!];
  const ends = nodes.map((n, i) => i).filter((i) => nodes[i].edges.length === 1);
  let best: number[][] = [];
  let bestScore = [-1, -1];
  for (const s of ends) {
    const prev = new Map<number, number>([[s, -1]]);
    const queue = [s];
    for (let k = 0; k < queue.length; k++)
      for (const e of nodes[queue[k]].edges)
        if (!prev.has(e.to)) {
          prev.set(e.to, queue[k]);
          queue.push(e.to);
        }
    for (const t of ends) {
      if (t === s) continue;
      const path: number[] = [];
      for (let x = t; x !== -1; x = prev.get(x)!) path.unshift(x);
      const score = [path.length, path.reduce((c, n) => c + nodes[n].carbons, 0)];
      if (score[0] > bestScore[0] || (score[0] === bestScore[0] && score[1] > bestScore[1])) {
        bestScore = score;
        best = [path];
      } else if (score[0] === bestScore[0] && score[1] === bestScore[1]) best.push(path);
    }
  }
  const plain = best.map((p) => writePath(nodes, p, false)!);
  const folded = best.map((p) => writePath(nodes, p, true));
  const unique = (xs: (string | null)[]) =>
    [...new Set(xs.filter((x): x is string => x !== null))].sort();
  const first = unique(plain);
  return [...first, ...unique(folded).filter((f) => !first.includes(f))];
}

export function condensed(mol: Molecule): string | null {
  return condensedForms(mol)[0] ?? null;
}
