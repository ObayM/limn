export interface Atom {
  el: string;
  charge: number;
  h: number;
  aromatic: boolean;
  bracket: boolean;
  col: number;
  map?: number;
}

export interface Bond {
  a: number;
  b: number;
  order: number;
  aromatic: boolean;
  direction?: '/' | '\\';
}

export interface Molecule {
  atoms: Atom[];
  bonds: Bond[];
}

export class SmilesError extends Error {
  column: number;
  constructor(message: string, column: number) {
    super(message);
    this.name = 'SmilesError';
    this.column = column;
  }
}

export const VALENCES: Record<string, number[]> = {
  C: [4],
  N: [3, 5],
  O: [2],
  S: [2, 4, 6],
  F: [1],
  Cl: [1],
  Br: [1],
  I: [1],
  H: [1],
};

const BRACKET_ELEMENTS = new Set([
  'H',
  'Li',
  'B',
  'C',
  'N',
  'O',
  'F',
  'Na',
  'Mg',
  'Al',
  'Si',
  'P',
  'S',
  'Cl',
  'K',
  'Ca',
  'Mn',
  'Fe',
  'Cu',
  'Zn',
  'Br',
  'Ag',
  'I',
  'Sn',
  'Pb',
]);
const AROMATIC_ELEMENTS = new Set(['c', 'n', 'o', 's']);
const BOND_SYMBOLS: Record<string, { order: number; aromatic: boolean; direction?: '/' | '\\' }> = {
  '-': { order: 1, aromatic: false },
  '=': { order: 2, aromatic: false },
  '#': { order: 3, aromatic: false },
  ':': { order: 1.5, aromatic: true },
  '/': { order: 1, aromatic: false, direction: '/' },
  '\\': { order: 1, aromatic: false, direction: '\\' },
};

interface PendingBond {
  symbol: string;
  col: number;
}

interface Open {
  atom: number;
  bond: PendingBond | null;
  col: number;
}

export function parseSmiles(smiles: string): Molecule {
  if (smiles.length === 0) throw new SmilesError('Empty SMILES.', 0);
  const atoms: Atom[] = [];
  const bonds: Bond[] = [];
  const explicit: (string | null)[] = [];
  const opens = new Map<number, Open>();
  const stack: { atom: number; col: number }[] = [];
  let prev = -1;
  let pending: PendingBond | null = null;
  let afterDot = true;
  let i = 0;

  const link = (a: number, b: number, bond: PendingBond | null, col: number) => {
    if (a === b) throw new SmilesError('An atom cannot bond to itself.', col);
    if (bonds.some((x) => (x.a === a && x.b === b) || (x.a === b && x.b === a)))
      throw new SmilesError('These two atoms are already bonded.', col);
    const spec = bond ? BOND_SYMBOLS[bond.symbol] : null;
    bonds.push({
      a,
      b,
      order: spec ? spec.order : 1,
      aromatic: spec ? spec.aromatic : false,
      ...(spec?.direction ? { direction: spec.direction } : {}),
    });
    explicit.push(bond ? bond.symbol : null);
  };

  const addAtom = (atom: Atom) => {
    const index = atoms.length;
    atoms.push(atom);
    if (prev >= 0 && !afterDot) link(prev, index, pending, atom.col);
    pending = null;
    afterDot = false;
    prev = index;
  };

  while (i < smiles.length) {
    const c = smiles[i];
    if (c === '[') {
      const end = smiles.indexOf(']', i);
      if (end < 0) throw new SmilesError('This [ is never closed.', i);
      addAtom(parseBracket(smiles.slice(i + 1, end), i));
      i = end + 1;
    } else if (c === 'C' && smiles[i + 1] === 'l') {
      addAtom(organic('Cl', false, i));
      i += 2;
    } else if (c === 'B' && smiles[i + 1] === 'r') {
      addAtom(organic('Br', false, i));
      i += 2;
    } else if ('CNOSFIH'.includes(c)) {
      addAtom(organic(c, false, i));
      i++;
    } else if (AROMATIC_ELEMENTS.has(c)) {
      addAtom(organic(c.toUpperCase(), true, i));
      i++;
    } else if (c === '*') {
      addAtom({ el: '*', charge: 0, h: 0, aromatic: false, bracket: false, col: i });
      i++;
    } else if (c in BOND_SYMBOLS) {
      if (pending) throw new SmilesError('Two bonds in a row.', i);
      if (prev < 0 || afterDot) throw new SmilesError('A bond needs an atom before it.', i);
      pending = { symbol: c, col: i };
      i++;
    } else if (c === '(') {
      if (prev < 0 || afterDot) throw new SmilesError('A branch needs an atom before it.', i);
      if (pending) throw new SmilesError('A bond cannot be followed by (.', i);
      if (smiles[i + 1] === ')') throw new SmilesError('Empty branch.', i);
      stack.push({ atom: prev, col: i });
      i++;
    } else if (c === ')') {
      if (stack.length === 0) throw new SmilesError('This ) has no matching (.', i);
      if (pending) throw new SmilesError('A bond must be followed by an atom.', pending.col);
      prev = stack.pop()!.atom;
      i++;
    } else if (c === '.') {
      if (pending) throw new SmilesError('A bond must be followed by an atom.', pending.col);
      if (stack.length > 0) throw new SmilesError('A . cannot appear inside a branch.', i);
      if (afterDot) throw new SmilesError('Nothing before this .', i);
      afterDot = true;
      i++;
    } else if ((c >= '0' && c <= '9') || c === '%') {
      let digit: number;
      const col = i;
      if (c === '%') {
        const two = smiles.slice(i + 1, i + 3);
        if (!/^\d\d$/.test(two)) throw new SmilesError('% needs two digits.', i);
        digit = parseInt(two, 10);
        i += 3;
      } else {
        digit = parseInt(c, 10);
        i++;
      }
      if (prev < 0 || afterDot) throw new SmilesError('A ring digit needs an atom before it.', col);
      if (smiles[col - 1] === ')')
        throw new SmilesError(
          'A ring digit must come right after its atom, not after a branch.',
          col
        );
      const open = opens.get(digit);
      if (!open) {
        opens.set(digit, { atom: prev, bond: pending, col });
        pending = null;
      } else {
        let bond = open.bond;
        if (pending && bond && pending.symbol !== bond.symbol)
          throw new SmilesError('The two ends of this ring bond disagree.', col);
        bond = bond ?? pending;
        link(open.atom, prev, bond, col);
        opens.delete(digit);
        pending = null;
      }
    } else {
      throw new SmilesError(`Unexpected "${c}".`, i);
    }
  }

  if (pending) throw new SmilesError('A bond must be followed by an atom.', pending.col);
  if (stack.length > 0)
    throw new SmilesError('This ( is never closed.', stack[stack.length - 1].col);
  for (const [digit, open] of opens)
    throw new SmilesError(`Ring ${digit} is opened here and never closed.`, open.col);
  if (afterDot) throw new SmilesError('Nothing after this .', smiles.length - 1);

  markAromatic(atoms, bonds, explicit);
  fillHydrogens(atoms, bonds);
  return { atoms, bonds };
}

function organic(el: string, aromatic: boolean, col: number): Atom {
  return { el, charge: 0, h: -1, aromatic, bracket: false, col };
}

function parseBracket(body: string, col: number): Atom {
  let k = 0;
  const at = (n: number) => col + 1 + n;
  if (/^\d/.test(body)) throw new SmilesError('Isotopes are not supported.', at(0));
  let sym = '';
  let aromatic = false;
  if (body.startsWith('*')) {
    sym = '*';
    k = 1;
  } else if (AROMATIC_ELEMENTS.has(body[0])) {
    sym = body[0].toUpperCase();
    aromatic = true;
    k = 1;
  } else {
    const two = body.slice(0, 2);
    if (two.length === 2 && BRACKET_ELEMENTS.has(two)) {
      sym = two;
      k = 2;
    } else if (BRACKET_ELEMENTS.has(body.slice(0, 1))) {
      sym = body.slice(0, 1);
      k = 1;
    } else {
      throw new SmilesError(`Unknown element in [${body}].`, at(0));
    }
  }
  if (body[k] === '@') throw new SmilesError('Chirality is not supported.', at(k));
  let h = 0;
  if (body[k] === 'H') {
    k++;
    const m = /^\d+/.exec(body.slice(k));
    if (m) {
      h = parseInt(m[0], 10);
      k += m[0].length;
    } else h = 1;
  }
  let charge = 0;
  const signs = /^(\++|-+)(\d+)?/.exec(body.slice(k));
  if (signs) {
    const sign = signs[1][0] === '+' ? 1 : -1;
    charge = sign * (signs[2] ? parseInt(signs[2], 10) : signs[1].length);
    k += signs[0].length;
  }
  let map: number | undefined;
  if (body[k] === ':') {
    const digits = /^\d+/.exec(body.slice(k + 1));
    if (!digits) throw new SmilesError('An atom map needs a number after the colon.', at(k));
    map = parseInt(digits[0], 10);
    if (map < 1) throw new SmilesError('An atom map starts at 1.', at(k + 1));
    k += 1 + digits[0].length;
  }
  if (k !== body.length) throw new SmilesError(`Unexpected "${body[k]}" in [${body}].`, at(k));
  return { el: sym, charge, h, aromatic, bracket: true, col, ...(map !== undefined && { map }) };
}

function markAromatic(atoms: Atom[], bonds: Bond[], explicit: (string | null)[]) {
  const adjacent = atoms.map(() => [] as number[]);
  bonds.forEach((b, i) => {
    adjacent[b.a].push(i);
    adjacent[b.b].push(i);
  });
  const inRing = (bi: number) => {
    const { a, b } = bonds[bi];
    const seen = new Set([a]);
    const queue = [a];
    while (queue.length) {
      const x = queue.shift()!;
      for (const e of adjacent[x]) {
        if (e === bi) continue;
        const y = bonds[e].a === x ? bonds[e].b : bonds[e].a;
        if (y === b) return true;
        if (!seen.has(y)) {
          seen.add(y);
          queue.push(y);
        }
      }
    }
    return false;
  };
  bonds.forEach((b, i) => {
    if (explicit[i] !== null) return;
    if (atoms[b.a].aromatic && atoms[b.b].aromatic && inRing(i)) {
      b.aromatic = true;
      b.order = 1.5;
    }
  });
}

function bondSum(atoms: Atom[], bonds: Bond[], index: number): number {
  let sum = 0;
  for (const b of bonds) if (b.a === index || b.b === index) sum += b.aromatic ? 1 : b.order;
  if (atoms[index].aromatic && (atoms[index].el === 'C' || atoms[index].el === 'N')) sum += 1;
  return sum;
}

export function implicitHydrogens(mol: Molecule, index: number): number | null {
  const atom = mol.atoms[index];
  const valences = VALENCES[atom.el];
  if (!valences) return null;
  const sum = bondSum(mol.atoms, mol.bonds, index);
  const allowed = valences.find((v) => v >= sum);
  return allowed === undefined ? null : allowed - sum;
}

function fillHydrogens(atoms: Atom[], bonds: Bond[]) {
  atoms.forEach((atom, index) => {
    if (atom.h >= 0) return;
    const h = implicitHydrogens({ atoms, bonds }, index);
    if (h === null)
      throw new SmilesError(
        `${atom.el} would have more than ${VALENCES[atom.el].slice(-1)[0]} bonds.`,
        atom.col
      );
    atom.h = h;
  });
}

export function neighborsOf(mol: Molecule): number[][] {
  const out = mol.atoms.map(() => [] as number[]);
  for (const b of mol.bonds) {
    out[b.a].push(b.b);
    out[b.b].push(b.a);
  }
  return out;
}

export function components(mol: Molecule): number[][] {
  const nb = neighborsOf(mol);
  const seen = new Array<boolean>(mol.atoms.length).fill(false);
  const out: number[][] = [];
  for (let s = 0; s < mol.atoms.length; s++) {
    if (seen[s]) continue;
    const comp = [s];
    seen[s] = true;
    for (let k = 0; k < comp.length; k++)
      for (const y of nb[comp[k]])
        if (!seen[y]) {
          seen[y] = true;
          comp.push(y);
        }
    out.push(comp.sort((x, y) => x - y));
  }
  return out;
}

export function kekulize(mol: Molecule): Molecule {
  const nb = mol.atoms.map(() => [] as number[]);
  mol.bonds.forEach((b, i) => {
    if (b.aromatic) {
      nb[b.a].push(i);
      nb[b.b].push(i);
    }
  });
  const needs = mol.atoms.map((a, i) => {
    if (!a.aromatic || nb[i].length === 0) return false;
    if (a.el === 'C') return true;
    if (a.el !== 'N') return false;
    const sigma = a.h + mol.bonds.filter((b) => b.a === i || b.b === i).length;
    return (a.charge === 0 && sigma === 2) || (a.charge === 1 && sigma === 3);
  });
  const doubled = new Set<number>();
  const matched = new Array<boolean>(mol.atoms.length).fill(false);
  const solve = (): boolean => {
    const free = mol.atoms.findIndex((_, i) => needs[i] && !matched[i]);
    if (free < 0) return true;
    for (const bi of nb[free]) {
      const b = mol.bonds[bi];
      const other = b.a === free ? b.b : b.a;
      if (!needs[other] || matched[other]) continue;
      matched[free] = matched[other] = true;
      doubled.add(bi);
      if (solve()) return true;
      doubled.delete(bi);
      matched[free] = matched[other] = false;
    }
    return false;
  };
  if (!solve()) throw new SmilesError('This aromatic system has no Kekulé structure.', 0);
  return {
    atoms: mol.atoms.map((a) => ({ ...a, aromatic: false })),
    bonds: mol.bonds.map((b, i) =>
      b.aromatic ? { ...b, aromatic: false, order: doubled.has(i) ? 2 : 1 } : { ...b }
    ),
  };
}
