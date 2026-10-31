import type { Molecule } from './smiles';

export const GROUP_NAMES = [
  'COOH',
  'ester',
  'CHO',
  'ketone',
  'OH',
  'ether',
  'NH2',
  'F',
  'Cl',
  'Br',
  'I',
  'alkene',
  'alkyne',
  'benzene',
] as const;
export type GroupName = (typeof GROUP_NAMES)[number];

export function functionalGroups(mol: Molecule): Partial<Record<GroupName, number[]>> {
  const out: Partial<Record<GroupName, Set<number>>> = {};
  const add = (name: GroupName, ...atoms: number[]) => {
    const set = (out[name] ??= new Set());
    atoms.forEach((a) => set.add(a));
  };
  const nb = mol.atoms.map(() => [] as { to: number; order: number; aromatic: boolean }[]);
  for (const b of mol.bonds) {
    nb[b.a].push({ to: b.b, order: b.order, aromatic: b.aromatic });
    nb[b.b].push({ to: b.a, order: b.order, aromatic: b.aromatic });
  }
  const el = (i: number) => mol.atoms[i].el;
  const taken = new Set<number>();

  mol.atoms.forEach((a, c) => {
    if (a.el !== 'C') return;
    const carbonyl = nb[c].find((e) => el(e.to) === 'O' && e.order === 2);
    if (!carbonyl) return;
    const single = nb[c].find((e) => el(e.to) === 'O' && e.order === 1 && !e.aromatic);
    if (single && mol.atoms[single.to].h > 0) {
      add('COOH', c, carbonyl.to, single.to);
      taken.add(single.to);
    } else if (single && nb[single.to].some((e) => e.to !== c && el(e.to) === 'C')) {
      add('ester', c, carbonyl.to, single.to);
      taken.add(single.to);
    } else if (a.h > 0) add('CHO', c, carbonyl.to);
    else if (!nb[c].some((e) => e !== carbonyl && (el(e.to) === 'N' || el(e.to) === 'O')))
      add('ketone', c, carbonyl.to);
  });

  mol.atoms.forEach((a, i) => {
    if (a.el === 'O' && !taken.has(i) && a.charge === 0 && !nb[i].some((e) => e.order === 2)) {
      const carbons = nb[i].filter((e) => el(e.to) === 'C').length;
      if (a.h > 0 && carbons === 1) add('OH', i);
      else if (a.h === 0 && carbons === 2) add('ether', i);
    }
    if (a.el === 'N' && a.h === 2 && nb[i].length === 1 && el(nb[i][0].to) === 'C') add('NH2', i);
    if (a.el === 'F' || a.el === 'Cl' || a.el === 'Br' || a.el === 'I') add(a.el, i);
  });

  for (const b of mol.bonds) {
    if (el(b.a) !== 'C' || el(b.b) !== 'C' || b.aromatic) continue;
    if (b.order === 2) add('alkene', b.a, b.b);
    if (b.order === 3) add('alkyne', b.a, b.b);
  }

  const six = (path: number[]): void => {
    const last = path[path.length - 1];
    if (path.length === 6) {
      if (nb[last].some((e) => e.to === path[0])) add('benzene', ...path);
      return;
    }
    for (const e of nb[last])
      if (e.aromatic && el(e.to) === 'C' && e.to > path[0] && !path.includes(e.to))
        six([...path, e.to]);
  };
  mol.atoms.forEach((a, i) => {
    if (a.aromatic && a.el === 'C') six([i]);
  });

  return Object.fromEntries(
    Object.entries(out).map(([k, v]) => [k, [...v!].sort((x, y) => x - y)])
  );
}
