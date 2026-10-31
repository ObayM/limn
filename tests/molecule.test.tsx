import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, it, expect } from 'vitest';
import { compile } from '@/engine/lang';
import { Scene } from '@/engine';
import { CompileError } from '@/engine/lang/errors';
import { layout2d } from '@/engine/chem/layout2d';

const scene = (body: string, head = 'aspect: equal') =>
  `scene plane {\n  x: [-6, 6]\n  y: [-4, 4]\n  ${head}\n  ${body}\n}`;
const ir = (body: string, head?: string) => compile(scene(body, head)) as any;
const html = (body: string) => renderToStaticMarkup(React.createElement(Scene, { ir: ir(body) }));
const fails = (src: string) => {
  try {
    compile(src);
  } catch (e) {
    return e as CompileError;
  }
  throw new Error('compiled');
};

describe('molecule', () => {
  it('draws ethanol in full as atoms, bonds and hydrogens that match the layout', () => {
    const out = ir('molecule e = "CCO" { view: full }');
    const l = layout2d('CCO', 'full');
    const atoms = out.objects.filter((o: any) => o.type === 'atom');
    expect(atoms).toHaveLength(l.atoms.length + l.hydrogens.length);
    expect(atoms.filter((o: any) => o.text === 'H')).toHaveLength(l.hydrogens.length);
    const lines = out.objects.filter((o: any) => o.type === 'line');
    expect(lines).toHaveLength(l.bonds.length + l.hydrogens.length);
    expect(atoms.map((o: any) => o.id)).toContain('e_O1');
  });

  it('writes the hydrogens into the carbons in the condensed view', () => {
    const texts = ir('molecule b = "CCCC" { view: condensed }')
      .objects.filter((o: any) => o.type === 'atom')
      .map((o: any) => o.text);
    expect(texts).toEqual(['CH3', 'CH2', 'CH2', 'CH3']);
  });

  it('gives skeletal carbons no letter, only their bonds', () => {
    const out = ir('molecule b = "CC(C)O" { view: skeletal }');
    expect(out.objects.filter((o: any) => o.type === 'atom').map((o: any) => o.text)).toEqual([
      'OH',
    ]);
    expect(out.objects.filter((o: any) => o.type === 'line')).toHaveLength(3);
  });

  it('draws a double bond as two lines and a triple as three', () => {
    const lines = (s: string) =>
      ir(`molecule m = "${s}" { view: skeletal }`).objects.filter((o: any) => o.type === 'line');
    expect(lines('C=C')).toHaveLength(2);
    expect(lines('C#C')).toHaveLength(3);
  });

  it('draws the aromatic circle for benzene', () => {
    const out = ir('molecule b = "c1ccccc1" { view: skeletal }');
    expect(out.objects.filter((o: any) => o.type === 'circle')).toHaveLength(1);
    expect(out.objects.filter((o: any) => o.type === 'line')).toHaveLength(6);
  });

  it('places the middle of the drawing at `at` and scales with `size`', () => {
    const out = ir('molecule m = "CC" { view: skeletal, at: (2, 1), size: 2 }');
    const [l] = out.objects;
    expect((l.x1 + l.x2) / 2).toBeCloseTo(2);
    expect(Math.hypot(l.x2 - l.x1, l.y2 - l.y1)).toBeCloseTo(2, 0);
  });

  it('names parts for attention: the molecule, an atom, a bond', () => {
    const out = ir(
      'molecule m = "CCO" { view: condensed }\n  step "a" { indicate: m }\n  step "b" { indicate: m_O1 }\n  step "c" { indicate: m_C2_O1 }'
    );
    expect(out.timeline).toHaveLength(3);
    expect(out.objects.every((o: any) => o.group.includes('m'))).toBe(true);
  });

  it('refuses attention on a part that is not there', () => {
    expect(() => ir('molecule m = "CCO"\n  step "a" { indicate: m_N1 }')).toThrow(
      /no object "m_N1"/
    );
  });

  it('carries colour, alpha and show to every part', () => {
    const out = ir(
      'bool on = true\n  molecule m = "CO" { color: primary, alpha: 0.5, show: on, width: 3 }'
    );
    for (const o of out.objects) {
      expect(o.alpha).toBe(0.5);
      expect(o.visibleIf).toBeDefined();
    }
    expect(out.objects[0].strokeWidth).toBe(3);
  });

  it('renders to clean SVG with the atom text', () => {
    const out = html('molecule m = "CC(C)O" { view: condensed }');
    expect(out).toContain('data-obj="m_O1"');
    expect(out).toContain('OH');
    expect(out).not.toContain('NaN');
  });

  it('renders a molecule inside a group that moves', () => {
    const out = ir('group g {\n    molecule m = "CO"\n  } { at: (1, 1), scale: 2 }');
    expect(out.objects.find((o: any) => o.type === 'atom').unit).toBe(2);
  });

  it('keeps atom text in an ltr island with latin symbols', () => {
    const out = renderToStaticMarkup(React.createElement(Scene, { ir: ir('molecule m = "CCl"') }));
    expect(out).toContain('direction="ltr"');
    expect(out).toContain('Cl');
  });
});

describe('molecule errors', () => {
  it('points at the SMILES column inside the source line', () => {
    const src = scene('molecule m = "CC(C"');
    const e = fails(src);
    expect(e.line).toBe(5);
    expect(e.raw).toMatch(/never closed/);
    expect(src.split('\n')[4].slice(e.col! - 1, e.col!)).toBe('(');
  });

  it('refuses a carbon with five bonds', () => {
    const e = fails(scene('molecule m = "CC(C)(C)(C)C"'));
    expect(e.raw).toMatch(/more than 4 bonds/);
    expect(e.col).toBeGreaterThan(1);
  });

  it('refuses an unknown view, a bad at, a bad size, a non-string', () => {
    expect(fails(scene('molecule m = "C" { view: flat }')).raw).toMatch(/full \| condensed/);
    expect(fails(scene('molecule m = "C" { at: 3 }')).raw).toMatch(/at: takes \(x, y\)/);
    expect(fails(scene('molecule m = "C" { size: 0 }')).raw).toMatch(/above zero/);
    expect(fails(scene('molecule m = C')).raw).toMatch(/quoted/);
    expect(fails(scene('molecule m = "C" { bogus: 1 }')).raw).toMatch(/bogus/);
  });

  it('needs aspect: equal', () => {
    expect(fails(scene('molecule m = "C"', 'grid')).raw).toMatch(/aspect: equal/);
  });

  it('is refused outside a plane', () => {
    const e = fails('scene numberline {\n  x: [-5, 5]\n  molecule m = "C"\n}');
    expect(e.raw).toMatch(/needs a plane or a space3 scene, not a numberline/);
  });

  it('refuses two molecules with one id', () => {
    expect(fails(scene('molecule m = "C"\n  molecule m = "O"')).raw).toMatch(/already used/);
  });
});

describe('molecule groups and readings', () => {
  const lit = (smiles: string, group: string) =>
    ir(`molecule m = "${smiles}" { view: full }`).objects.filter((o: any) =>
      o.group.includes(`m_${group}`)
    );

  it('lights the hydroxyl: its O, its H and the bond between', () => {
    const ids = lit('CCO', 'OH').map((o: any) => o.id);
    expect(ids).toContain('m_O1');
    expect(ids).toContain('m_O1_H6.1');
    expect(ids).toHaveLength(3);
  });

  it('finds the carboxyl, the carbonyl, the ester and the halogen', () => {
    expect(
      lit('CC(=O)O', 'COOH')
        .filter((o: any) => o.type === 'atom')
        .map((o: any) => o.id)
    ).toEqual(expect.arrayContaining(['m_C2', 'm_O1', 'm_O2']));
    expect(lit('CC(=O)C', 'ketone').length).toBeGreaterThan(0);
    expect(lit('CC=O', 'CHO').length).toBeGreaterThan(0);
    expect(lit('CC(=O)OC', 'ester').length).toBeGreaterThan(0);
    expect(lit('CCBr', 'Br').map((o: any) => o.id)).toContain('m_Br1');
    expect(lit('CC(=O)O', 'ketone')).toHaveLength(0);
  });

  it('finds the double bond and the benzene ring with its circle', () => {
    expect(lit('C=C', 'alkene').filter((o: any) => o.type === 'line').length).toBe(6);
    expect(lit('c1ccccc1', 'benzene').some((o: any) => o.type === 'circle')).toBe(true);
  });

  it('lets a step point at a group and refuses one the molecule lacks', () => {
    expect(() => ir('molecule m = "CCO"\n  step "a" { indicate: m_OH }')).not.toThrow();
    expect(() => ir('molecule m = "CCC"\n  step "a" { indicate: m_OH }')).toThrow(
      /no object "m_OH"/
    );
  });

  it('fills formula and mass into a label', () => {
    const label = (text: string, props = '') =>
      ir(`molecule m = "CCO"\n  label at (0, 0) = "${text}"${props}`).objects.find(
        (o: any) => o.type === 'label'
      );
    expect(label('{formula(m)}').text).toBe('C₂H₆O');
    expect(label('{formula(m)}', ' { tex }').text).toBe('C_{2}H_{6}O');
    expect(label('M = {mass(m)} g/mol').text).toBe('M = 46 g/mol');
  });

  it('refuses a reading of a molecule that is not declared', () => {
    expect(() => ir('label at (0, 0) = "{formula(x)}"')).toThrow(/no molecule "x"/);
  });
});
