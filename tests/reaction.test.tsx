import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, it, expect } from 'vitest';
import { compile } from '@/engine/lang';
import { Scene } from '@/engine';
import { CompileError } from '@/engine/lang/errors';
import { evalNumber, alphaOf } from '@/engine/runtime/eval';
import { parseSmiles, SmilesError } from '@/engine/chem/smiles';
import { drawReaction } from '@/engine/chem/reaction';
import { drawMolecule } from '@/engine/chem/draw';

const ETHENE = '[CH2:1]=[CH2:2].[Br:3][Br:4]>>[Br:3][CH2:1][CH2:2][Br:4]';
const HBR = '[CH3:1][CH:2]=[CH2:3].[H:4][Br:5]>>[CH3:1][CH:2]([Br:5])[CH2:3][H:4]';

const scene = (body: string, head = 'aspect: equal') =>
  `scene plane {\n  x: [-8, 8]\n  y: [-4, 4]\n  ${head}\n  param p = 0 { range: [0, 1] }\n  ${body}\n}`;
const ir = (body: string, head?: string) => compile(scene(body, head)) as any;
const rx = (smiles: string, props = 'by: p') => ir(`reaction r = "${smiles}" { ${props} }`);
const fails = (src: string) => {
  try {
    compile(src);
  } catch (e) {
    return e as CompileError;
  }
  throw new Error('compiled');
};
const obj = (out: any, id: string) => out.objects.find((o: any) => o.id === id);
const at = (v: any, by: number) => evalNumber(v, { p: by });

describe('atom maps in SMILES', () => {
  it('reads the number after the colon', () => {
    const m = parseSmiles('[CH2:1]=[CH2:12]');
    expect(m.atoms.map((a) => [a.h, a.map])).toEqual([
      [2, 1],
      [2, 12],
    ]);
  });

  it('leaves unmapped atoms without a map', () => {
    expect(parseSmiles('[CH3:7]C').atoms.map((a) => a.map)).toEqual([7, undefined]);
  });

  it('refuses a map with no number or a zero map', () => {
    expect(() => parseSmiles('[CH2:]')).toThrow(SmilesError);
    expect(() => parseSmiles('[CH2:0]')).toThrow(SmilesError);
  });
});

describe('reaction', () => {
  it('compiles to lines, atoms and the drawn hydrogens, all under one id', () => {
    const out = rx(ETHENE);
    const atoms = out.objects.filter((o: any) => o.type === 'atom');
    expect(atoms.filter((o: any) => o.text === 'H')).toHaveLength(4);
    expect(atoms.map((o: any) => o.id)).toEqual(
      expect.arrayContaining(['r_C1', 'r_C2', 'r_Br1', 'r_Br2'])
    );
    expect(out.objects.every((o: any) => o.group.includes('r'))).toBe(true);
  });

  it('draws the reactants at by 0 and the products at by 1, each as its own molecule', () => {
    const out = rx(ETHENE);
    const gap = (a: string, b: string, by: number) => {
      const [p, q] = [obj(out, a), obj(out, b)];
      return Math.hypot(at(p.x, by) - at(q.x, by), at(p.y, by) - at(q.y, by));
    };
    const span = (d: ReturnType<typeof drawMolecule>, a: string, b: string) => {
      const [p, q] = [a, b].map((id) => d.atoms.find((x) => x.id === id)!);
      return Math.hypot(p.x - q.x, p.y - q.y);
    };
    const [from, to] = [drawMolecule('C=C.BrBr', 'full'), drawMolecule('BrCCBr', 'full')];
    expect(gap('r_Br1', 'r_Br2', 0)).toBeCloseTo(span(from, 'Br1', 'Br2'), 4);
    expect(gap('r_C1', 'r_C2', 0)).toBeCloseTo(span(from, 'C1', 'C2'), 4);
    expect(gap('r_C1', 'r_C2', 1)).toBeCloseTo(span(to, 'C1', 'C2'), 4);
  });

  it('moves a mapped atom in a straight line, halfway at by 0.5', () => {
    const out = rx(ETHENE);
    const br = obj(out, 'r_Br1');
    const [x0, x1] = [at(br.x, 0), at(br.x, 1)];
    expect(at(br.x, 0.5)).toBeCloseTo((x0 + x1) / 2, 5);
    expect(x0).not.toBeCloseTo(x1, 3);
    expect(br.alpha).toBeUndefined();
  });

  it('fades a broken bond out over the first half and a formed one in over the second', () => {
    const out = rx(ETHENE);
    const broken = obj(out, 'r_Br1_Br2.1');
    expect(alphaOf(broken, { p: 0 })).toBe(1);
    expect(alphaOf(broken, { p: 0.25 })).toBeCloseTo(0.5, 5);
    expect(alphaOf(broken, { p: 0.5 })).toBe(0);
    expect(alphaOf(broken, { p: 1 })).toBe(0);
    const formed = out.objects.find((o: any) => o.group.includes('r_formed'));
    expect(alphaOf(formed, { p: 0.5 })).toBe(0);
    expect(alphaOf(formed, { p: 0.75 })).toBeCloseTo(0.5, 5);
    expect(alphaOf(formed, { p: 1 })).toBe(1);
  });

  it('fades only the pi bond when C=C becomes C-C, and the sigma line stays', () => {
    const out = rx(ETHENE);
    const [one, two] = [obj(out, 'r_C1_C2.1'), obj(out, 'r_C1_C2.2')];
    expect(one.alpha).toBeUndefined();
    expect(alphaOf(two, { p: 0.5 })).toBe(0);
    expect(two.group).toContain('r_broken');
    expect(one.group).not.toContain('r_broken');
  });

  it('keeps a bond that is on both sides, following its atoms', () => {
    const out = rx(ETHENE);
    const ch = out.objects.filter((o: any) => o.type === 'line' && o.id.startsWith('r_C1_H'));
    expect(ch).toHaveLength(2);
    for (const l of ch) expect(l.alpha).toBeUndefined();
  });

  it('fades an unmapped atom out among the reactants and in among the products', () => {
    const out = rx('[CH2:1]=[CH2:2].BrBr>>Br[CH2:1][CH2:2]Br');
    const fades = out.objects.filter((o: any) => o.type === 'atom' && o.id.includes('Br'));
    expect(fades).toHaveLength(4);
    const alphas = fades.map((o: any) => [alphaOf(o, { p: 0 }), alphaOf(o, { p: 1 })]);
    expect(alphas.filter(([a, b]: number[]) => a === 1 && b === 0)).toHaveLength(2);
    expect(alphas.filter(([a, b]: number[]) => a === 0 && b === 1)).toHaveLength(2);
  });

  it('pairs the hydrogen HBr loses with the carbon it lands on, so it travels', () => {
    const d = drawReaction(HBR);
    expect(d.atoms.filter((a) => a.text === 'H' && a.fade !== 'stay')).toHaveLength(0);
    const hBr = d.lines.find((l) => l.broken && l.bond.includes('Br'));
    expect(hBr).toBeDefined();
    const moving = d.atoms.filter(
      (a) => a.text === 'H' && Math.hypot(a.from.x - a.to.x, a.from.y - a.to.y) > 2
    );
    expect(moving.length).toBeGreaterThanOrEqual(1);
  });

  it('names a bond that breaks and one that forms as groups', () => {
    const out = rx(HBR);
    const groups = new Set(out.objects.flatMap((o: any) => o.group));
    expect(groups.has('r_broken')).toBe(true);
    expect(groups.has('r_formed')).toBe(true);
    expect(groups.has('r_m5')).toBe(true);
    const run = ir(
      `reaction r = "${HBR}" { by: p }\n  step "a" { indicate: r_broken }\n  step "b" { indicate: r_formed }\n  step "c" { focus: r_m5 }`
    );
    expect(run.timeline).toHaveLength(3);
  });

  it('keeps the ring circle when a substituted benzene stays aromatic', () => {
    const out = rx(
      '[cH:1]1[cH:2][cH:3][cH:4][cH:5][cH:6]1.[Br:7][Br:8]>>[Br:7][c:1]1[cH:2][cH:3][cH:4][cH:5][cH:6]1.[BrH:8]'
    );
    const rings = out.objects.filter((o: any) => o.type === 'circle');
    expect(rings).toHaveLength(1);
    expect(rings[0].alpha).toBeUndefined();
  });

  it('takes any expression for by, and a constant draws one frame', () => {
    const live = rx(ETHENE, 'by: p * 0.5');
    expect(at(obj(live, 'r_Br1').x, 1)).toBeCloseTo(at(obj(rx(ETHENE), 'r_Br1').x, 0.5), 5);
    const still = rx(ETHENE, 'by: 1');
    expect(typeof obj(still, 'r_Br1').x).toBe('number');
    expect(obj(still, 'r_Br1').x).toBeCloseTo(at(obj(rx(ETHENE), 'r_Br1').x, 1), 5);
  });

  it('clamps by to the range 0 to 1', () => {
    const out = rx(ETHENE);
    expect(evalNumber(obj(out, 'r_Br1').x, { p: 5 })).toBeCloseTo(at(obj(out, 'r_Br1').x, 1), 5);
  });

  it('puts the middle of the drawing at `at` and scales with `size`', () => {
    const base = rx(ETHENE, 'by: 1');
    const moved = rx(ETHENE, 'by: 1, at: (2, 1), size: 2');
    const [a, b] = [obj(base, 'r_C1'), obj(moved, 'r_C1')];
    expect(b.unit).toBe(2);
    expect(b.x).toBeCloseTo(2 + a.x * 2, 5);
    expect(b.y).toBeCloseTo(1 + a.y * 2, 5);
  });

  it('renders in SSR at the start, the middle and the end', () => {
    for (const by of [0, 0.5, 1]) {
      const out = compile(scene(`reaction r = "${HBR}" { by: ${by} }`)) as any;
      const html = renderToStaticMarkup(React.createElement(Scene, { ir: out }));
      expect(html).toContain('<svg');
      expect(html).toContain('<text');
    }
  });
});

describe('stable product layout', () => {
  const addition = [
    ['ethene and bromine', ETHENE, ['C1', 'C2']],
    ['propene and HBr', HBR, ['C1', 'C2', 'C3']],
    ['ethyne and hydrogen', '[CH:1]#[CH:2].[H:3][H:4]>>[CH:1]([H:3])=[CH:2][H:4]', ['C1', 'C2']],
  ] as const;

  for (const [name, smiles, carbons] of addition) {
    it(`keeps every carbon of ${name} where it was`, () => {
      const d = drawReaction(smiles);
      expect(d.stable).toBe(true);
      for (const id of carbons) {
        const a = d.atoms.find((x) => x.id === id)!;
        expect(a.from).toEqual(a.to);
      }
    });
  }

  it('keeps the whole ring of a substituted benzene in place', () => {
    const d = drawReaction(
      '[cH:1]1[cH:2][cH:3][cH:4][cH:5][cH:6]1.[Br:7][Br:8]>>[Br:7][c:1]1[cH:2][cH:3][cH:4][cH:5][cH:6]1.[BrH:8]'
    );
    expect(d.stable).toBe(true);
    for (const a of d.atoms.filter((x) => x.text === 'C')) expect(a.from).toEqual(a.to);
  });

  it('keeps the acid skeleton of an ester and moves only the alcohol and the water', () => {
    const d = drawReaction(
      '[CH3:1][C:2](=[O:3])[O:4][H:5].[H:6][O:7][CH2:8][CH3:9]>>[CH3:1][C:2](=[O:3])[O:7][CH2:8][CH3:9].[H:5][O:4][H:6]'
    );
    expect(d.stable).toBe(true);
    for (const m of [1, 2, 3, 4]) {
      const a = d.atoms.find((x) => x.maps.includes(m) && x.text !== 'H')!;
      expect(a.from).toEqual(a.to);
    }
  });

  it('puts a new bond on the grid, 90 degrees from the chain', () => {
    const d = drawReaction(HBR);
    const at = (id: string) => d.atoms.find((x) => x.id === id)!.to;
    const br = at('Br1');
    const c2 = at('C2');
    expect(Math.abs(br.x - c2.x)).toBeLessThan(1e-6);
  });

  it('draws the product bonds at a steady length', () => {
    const d = drawReaction(HBR);
    const lines = d.lines.filter((l) => l.fade !== 'out');
    for (const l of lines) {
      const len = Math.hypot(l.to[2] - l.to[0], l.to[3] - l.to[1]);
      expect(len).toBeGreaterThan(0.4);
    }
  });
});

describe('reaction errors', () => {
  const msg = (smiles: string, props = 'by: p') =>
    fails(scene(`reaction r = "${smiles}" { ${props} }`)).message;

  it('refuses a reaction that does not conserve its elements', () => {
    const m = msg('[CH2:1]=[CH2:2].BrBr>>Br[CH2:1][CH2:2]');
    expect(m).toMatch(/not conserved/);
    expect(m).toMatch(/Br: 2 against 1/);
  });

  it('counts the implicit hydrogens of a bracket atom', () => {
    expect(msg('[CH2:1]=[CH2:2]>>[CH3:1][CH2:2]')).toMatch(/H: 4 against 5/);
  });

  it('counts the hydrogens of an organic atom too', () => {
    expect(msg('C=C>>CC')).toMatch(/H: 4 against 6/);
  });

  it('refuses charge that does not balance', () => {
    expect(msg('[Na+].[Cl]>>[Na].[Cl]')).toMatch(/charge is not conserved/);
  });

  it('refuses a map used twice on one side', () => {
    expect(msg('[CH3:1][CH3:1]>>[CH3:1][CH3:2]')).toMatch(/map 1 is used twice on the reactants/);
  });

  it('refuses a map on one side only', () => {
    expect(msg('[CH3:1][CH3:2]>>[CH3:1][CH3]')).toMatch(
      /map 2 is on the reactants but nowhere on the products/
    );
    expect(msg('[CH3:1][CH3]>>[CH3:1][CH3:2]')).toMatch(
      /map 2 is on the products but nowhere on the reactants/
    );
  });

  it('refuses a mapped atom that changes element', () => {
    expect(msg('[CH3:1][OH:2]>>[CH3:1][SH:2]')).toMatch(/map 2 is O on the reactants and S/);
  });

  it('refuses a mapped hydrogen on an atom with no map', () => {
    expect(msg('[H:1]Br>>Br[H:1]')).toMatch(/no map/);
  });

  it('needs the arrow, both sides and by', () => {
    expect(msg('C=C')).toMatch(/needs ">>"/);
    expect(msg('>>C')).toMatch(/nothing on the reactants/);
    expect(msg('C>>')).toMatch(/nothing on the products/);
    expect(fails(scene('reaction r = "C>>C"')).message).toMatch(/needs by/);
  });

  it('points at the column of a bad SMILES, products included', () => {
    const e = fails(scene('reaction r = "CC>>C(C" { by: p }'));
    expect(e.message).toMatch(/never closed/);
    const src = scene('reaction r = "CC>>C(C" { by: p }').split('\n');
    const line = src.findIndex((l) => l.includes('reaction')) + 1;
    expect(e.line).toBe(line);
    expect(e.col).toBe(src[line - 1].indexOf('C(C') + 2);
  });

  it('needs aspect: equal and a plane', () => {
    expect(fails(scene(`reaction r = "C>>C" { by: p }`, 'grid')).message).toMatch(/aspect: equal/);
  });

  it('refuses an id already taken', () => {
    expect(
      fails(scene('molecule r = "C"\n  reaction r = "[CH4:1]>>[CH4:1]" { by: p }')).message
    ).toMatch(/already used/);
  });
});
