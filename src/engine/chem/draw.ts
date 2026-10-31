import { layout2d, type Layout, type View } from './layout2d';
import { functionalGroups } from './groups';
import { parseSmiles, SmilesError, type Molecule } from './smiles';

export const FONT_U = 0.4;
const PAD = 0.06;
const SUB = 0.7;
const DOUBLE = 0.1;
const TRIPLE = 0.16;
const INNER = 0.62;

export interface LabelPart {
  s: string;
  kind: 'base' | 'sub' | 'sup';
}

const LABEL = /^(\*|[A-Z][a-z]?)(H)?(\d+)?(\d*[+-])?$/;

export function labelParts(text: string): LabelPart[] {
  const m = LABEL.exec(text);
  if (!m) return [{ s: text, kind: 'base' }];
  const [, el, h, n, charge] = m;
  const parts: LabelPart[] = [{ s: el + (h ?? ''), kind: 'base' }];
  if (h && n) parts.push({ s: n, kind: 'sub' });
  else if (n) return [{ s: text, kind: 'base' }];
  if (charge) parts.push({ s: charge.replace('-', '−'), kind: 'sup' });
  return parts;
}

function glyph(ch: string): number {
  if (/[ilIjtf1]/.test(ch)) return 0.34;
  if (/[+−-]/.test(ch)) return 0.5;
  if (/[0-9]/.test(ch)) return 0.58;
  if (/[a-z]/.test(ch)) return 0.55;
  if (ch === 'M' || ch === 'W') return 0.88;
  return 0.68;
}

const widthOf = (s: string, scale = 1) => [...s].reduce((t, c) => t + glyph(c) * scale, 0);

export function symbolOf(text: string): string {
  const m = /^(\*|[A-Z][a-z]?)/.exec(text);
  return m ? m[1] : text.slice(0, 1);
}

export interface LabelBox {
  left: number;
  right: number;
  half: number;
}

export function labelBox(text: string): LabelBox {
  const first = widthOf(symbolOf(text));
  let total = 0;
  for (const p of labelParts(text)) total += widthOf(p.s, p.kind === 'base' ? 1 : SUB);
  return { left: first / 2, right: total - first / 2, half: 0.36 };
}

export interface DrawnLabel {
  id: string;
  x: number;
  y: number;
  text: string;
}

export interface DrawnLine {
  id: string;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

export type NodeRef = ['a' | 'h', number];

export interface DrawnBondGroup {
  id: string;
  lines: DrawnLine[];
  ends: [NodeRef, NodeRef];
}

export interface DrawnCircle {
  id: string;
  x: number;
  y: number;
  r: number;
  atoms: number[];
}

export interface Drawing {
  atoms: DrawnLabel[];
  hydrogens: DrawnLabel[];
  bonds: DrawnBondGroup[];
  rings: DrawnCircle[];
  width: number;
  height: number;
  atomIds: string[];
  hydrogenIds: string[];
  hydrogenOf: number[];
  groups: Record<string, string[]>;
  molecule: Molecule;
}

interface Pt {
  x: number;
  y: number;
}

function reach(box: LabelBox, dx: number, dy: number): number {
  const ex = dx > 0 ? box.right : box.left;
  const tx = Math.abs(dx) < 1e-9 ? Infinity : (ex * FONT_U) / Math.abs(dx);
  const ty = Math.abs(dy) < 1e-9 ? Infinity : (box.half * FONT_U) / Math.abs(dy);
  return Math.min(tx, ty) + PAD;
}

const num = (n: number) => Math.round(n * 1e6) / 1e6;

export function drawMolecule(input: string | Molecule, view: View): Drawing {
  return drawLayout(layout2d(input, view), false);
}

export function drawLayout(layout: Layout, keepFrame: boolean): Drawing {
  const mol = layout.molecule;
  const count: Record<string, number> = {};
  const atomIds = layout.atoms.map((a) => {
    const el = a.el === '*' ? 'R' : a.el;
    count[el] = (count[el] ?? 0) + 1;
    return `${el}${count[el]}`;
  });
  const hydrogenIds = layout.hydrogens.map((_, i) => `H${i + 1}`);

  const all = [...layout.atoms, ...layout.hydrogens];
  const minX = Math.min(...all.map((p) => p.x));
  const maxX = Math.max(...all.map((p) => p.x));
  const minY = Math.min(...all.map((p) => p.y));
  const maxY = Math.max(...all.map((p) => p.y));
  const cx = keepFrame ? 0 : (minX + maxX) / 2;
  const cy = keepFrame ? 0 : (minY + maxY) / 2;
  const at = (p: Pt): Pt => ({ x: num(p.x - cx), y: num(cy - p.y) });

  const texts = layout.atoms.map((a) => a.label);
  const boxes = texts.map((t) => (t ? labelBox(t) : null));
  const hBox = labelBox('H');

  const trimmed = (p: Pt, q: Pt, boxP: LabelBox | null, boxQ: LabelBox | null) => {
    const dx = q.x - p.x;
    const dy = q.y - p.y;
    const len = Math.hypot(dx, dy);
    const ux = dx / len;
    const uy = dy / len;
    const t1 = boxP ? reach(boxP, ux, uy) : 0;
    const t2 = boxQ ? reach(boxQ, -ux, -uy) : 0;
    return {
      a: { x: p.x + ux * t1, y: p.y + uy * t1 },
      b: { x: q.x - ux * t2, y: q.y - uy * t2 },
      nx: -uy,
      ny: ux,
    };
  };

  const strands = (
    id: string,
    ends: [NodeRef, NodeRef],
    p: Pt,
    q: Pt,
    boxP: LabelBox | null,
    boxQ: LabelBox | null,
    order: number
  ) => {
    const t = trimmed(p, q, boxP, boxQ);
    const offsets =
      order === 2 ? [-DOUBLE / 2, DOUBLE / 2] : order === 3 ? [-TRIPLE, 0, TRIPLE] : [0];
    const lines = offsets.map((o, k) => {
      const a = at({ x: t.a.x + t.nx * o, y: t.a.y + t.ny * o });
      const b = at({ x: t.b.x + t.nx * o, y: t.b.y + t.ny * o });
      return { id: `${id}.${k + 1}`, x1: a.x, y1: a.y, x2: b.x, y2: b.y };
    });
    return { id, lines, ends };
  };

  const bonds: DrawnBondGroup[] = [];
  layout.bonds.forEach((b) => {
    const circled = layout.rings.some(
      (r) => r.circle && r.atoms.includes(b.a) && r.atoms.includes(b.b)
    );
    const order = circled ? 1 : b.aromatic && b.order === 1 ? 1 : b.order;
    bonds.push(
      strands(
        `${atomIds[b.a]}_${atomIds[b.b]}`,
        [
          ['a', b.a],
          ['a', b.b],
        ],
        layout.atoms[b.a],
        layout.atoms[b.b],
        boxes[b.a],
        boxes[b.b],
        order
      )
    );
  });
  layout.hydrogens.forEach((h, i) => {
    bonds.push(
      strands(
        `${atomIds[h.of]}_${hydrogenIds[i]}`,
        [
          ['a', h.of],
          ['h', i],
        ],
        layout.atoms[h.of],
        h,
        boxes[h.of],
        hBox,
        1
      )
    );
  });

  const rings: DrawnCircle[] = [];
  const ringIds: (string | null)[] = layout.rings.map((r) => {
    if (!r.circle) return null;
    const c = at(r);
    const id = `ring${rings.length + 1}`;
    rings.push({ id, x: c.x, y: c.y, r: num(r.radius * INNER), atoms: r.atoms });
    return id;
  });

  const atoms: DrawnLabel[] = [];
  layout.atoms.forEach((a, i) => {
    const text = texts[i];
    if (!text) return;
    const p = at(a);
    atoms.push({ id: atomIds[i], x: p.x, y: p.y, text });
  });
  const hydrogens = layout.hydrogens.map((h, i) => {
    const p = at(h);
    return { id: hydrogenIds[i], x: p.x, y: p.y, text: 'H' };
  });

  const groups: Record<string, string[]> = {};
  for (const [name, members] of Object.entries(functionalGroups(mol))) {
    const set = new Set(members);
    const parts: string[] = [];
    members!.forEach((i) => {
      parts.push(atomIds[i]);
    });
    layout.hydrogens.forEach((h, i) => {
      if (set.has(h.of)) parts.push(hydrogenIds[i], `${atomIds[h.of]}_${hydrogenIds[i]}`);
    });
    layout.bonds.forEach((b) => {
      if (set.has(b.a) && set.has(b.b)) parts.push(`${atomIds[b.a]}_${atomIds[b.b]}`);
    });
    if (name === 'benzene')
      layout.rings.forEach((r, i) => {
        if (ringIds[i] && r.atoms.every((x) => set.has(x))) parts.push(ringIds[i]!);
      });
    groups[name] = parts;
  }

  return {
    groups,
    atoms,
    hydrogens,
    bonds,
    rings,
    width: num(layout.width),
    height: num(layout.height),
    atomIds,
    hydrogenIds,
    hydrogenOf: layout.hydrogens.map((h) => h.of),
    molecule: mol,
  };
}

export { SmilesError, parseSmiles };
