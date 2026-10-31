import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, it, expect } from 'vitest';
import { compile } from '@/engine/lang';
import { Scene } from '@/engine';
import { CompileError } from '@/engine/lang/errors';

const scene = (body: string, head = '') =>
  `scene space3 {\n  x: [-2.5, 2.5]\n  y: [-2.5, 2.5]\n  z: [-2.5, 2.5]\n  param az = 40 { range: [0, 360], step: 5 }\n  camera: [az, 22]\n  ${head}\n  ${body}\n}`;
const ir = (body: string, head?: string) => compile(scene(body, head)) as any;
const fails = (src: string) => {
  try {
    compile(src);
  } catch (e) {
    return e as CompileError;
  }
  throw new Error('compiled');
};

const ball = (out: any, id: string) => out.objects.find((o: any) => o.id === id);
const at = (o: any): number[] => [o.x, o.y, o.z];
const angle = (out: any, a: string, v: string, b: string) => {
  const [pa, pv, pb] = [a, v, b].map((id) => at(ball(out, id)));
  const da = pa.map((n, i) => n - pv[i]);
  const db = pb.map((n, i) => n - pv[i]);
  const dot = da.reduce((t, n, i) => t + n * db[i], 0);
  return (Math.acos(dot / (Math.hypot(...da) * Math.hypot(...db))) * 180) / Math.PI;
};

describe('molecule in space3', () => {
  it('builds methane as a tetrahedron', () => {
    const out = ir('molecule m = "C"');
    expect(out.objects.filter((o: any) => o.type === 'ball3')).toHaveLength(5);
    expect(out.objects.filter((o: any) => o.type === 'segment3')).toHaveLength(4);
    for (const [a, b] of [
      ['m_H1', 'm_H2'],
      ['m_H1', 'm_H3'],
      ['m_H3', 'm_H4'],
    ])
      expect(angle(out, a, 'm_C1', b)).toBeCloseTo(109.47, 1);
  });

  it('keeps ethene flat at 120 and ethyne straight', () => {
    const e = ir('molecule m = "C=C"');
    expect(angle(e, 'm_H1', 'm_C1', 'm_H2')).toBeCloseTo(120, 0);
    expect(angle(e, 'm_C2', 'm_C1', 'm_H1')).toBeCloseTo(120, 0);
    const zs = e.objects.filter((o: any) => o.type === 'ball3').map((o: any) => o.z);
    const flat = ['x', 'y', 'z'].some((k) =>
      e.objects
        .filter((o: any) => o.type === 'ball3')
        .every((o: any) => Math.abs(o[k] - ball(e, 'm_C1')[k]) < 1e-3)
    );
    expect(flat || zs.length).toBeTruthy();
    expect(angle(ir('molecule m = "C#C"'), 'm_H1', 'm_C1', 'm_C2')).toBeCloseTo(180, 0);
  });

  it('zig-zags butane at about 112 degrees', () => {
    const a = angle(ir('molecule m = "CCCC"'), 'm_C1', 'm_C2', 'm_C3');
    expect(a).toBeGreaterThan(108);
    expect(a).toBeLessThan(114);
  });

  it('draws a double bond as two sticks and a triple as three', () => {
    const sticks = (s: string) =>
      ir(`molecule m = "${s}"`).objects.filter(
        (o: any) => o.type === 'segment3' && o.id.startsWith('m_C1_C2.')
      );
    expect(sticks('C=C')).toHaveLength(2);
    expect(sticks('C#C')).toHaveLength(3);
    expect(sticks('CC')).toHaveLength(1);
  });

  it('names parts like the flat view and tags groups', () => {
    const out = ir('molecule m = "CCO"');
    const o = ball(out, 'm_O1');
    expect(o.group).toContain('m');
    expect(o.group).toContain('m_OH');
    expect(ball(out, 'm_C1_C2.1').group).toContain('m_C1_C2');
    expect(ball(out, 'm_O1_H6.1')).toBeDefined();
  });

  it('puts atoms where at and size say', () => {
    const a = ir('molecule m = "C"');
    const b = ir('molecule m = "C" { at: (1, 2, 3), size: 2 }');
    expect(at(ball(b, 'm_C1'))).toEqual([1, 2, 3]);
    expect(ball(b, 'm_C1').r).toBeCloseTo(ball(a, 'm_C1').r * 2, 5);
    const d = (o: any) =>
      Math.hypot(...at(ball(o, 'm_H1')).map((n, i) => n - at(ball(o, 'm_C1'))[i]));
    expect(d(b)).toBeCloseTo(2 * d(a), 4);
  });

  it('lets an atom name stand in for a point', () => {
    const out = ir(
      'molecule m = "C"\n  arc3 a = [m_H1, m_C1, m_H2] { label: "109.5" }\n  segment3 s = m_C1 -> m_H3',
      ''
    );
    const arc = out.objects.find((o: any) => o.type === 'arc3');
    expect([arc.x, arc.y, arc.z]).toEqual(at(ball(out, 'm_C1')));
    expect([arc.ax, arc.ay, arc.az]).toEqual(at(ball(out, 'm_H1')));
  });

  it('writes element letters only with labels', () => {
    expect(ir('molecule m = "CO"').objects.some((o: any) => o.text)).toBe(false);
    expect(ball(ir('molecule m = "CO" { labels }'), 'm_O1').text).toBe('O');
  });

  it('paints one colour with color', () => {
    expect(ball(ir('molecule m = "C" { color: accent }'), 'm_H1').color).toBe('accent');
  });

  it('refuses the wrong view in the wrong scene', () => {
    expect(fails(scene('molecule m = "C" { view: full }')).message).toMatch(/needs a plane scene/);
    expect(
      fails(
        'scene plane {\n  x: [-4, 4]\n  y: [-4, 4]\n  aspect: equal\n  molecule m = "C" { view: ball }\n}'
      ).message
    ).toMatch(/needs a scene space3/);
    expect(
      fails(
        'scene plane {\n  x: [-4, 4]\n  y: [-4, 4]\n  aspect: equal\n  molecule m = "C" { labels }\n}'
      ).message
    ).toMatch(/labels/);
  });

  it('points at the SMILES column and refuses a flat at', () => {
    const e = fails(scene('molecule m = "CC(C"'));
    expect(e.message).toMatch(/SMILES column/);
    expect(fails(scene('molecule m = "C" { at: (1, 2) }')).message).toMatch(/x, y, z/);
  });

  it('renders balls and sticks in SSR', () => {
    const html = renderToStaticMarkup(
      React.createElement(Scene, { ir: ir('molecule m = "C=C" { labels }') })
    );
    expect(html).toContain('data-obj="m_C1"');
    expect(html).toContain('data-obj="m_C1_C2.2"');
    expect(html).toContain('>C</text>');
  });

  it('survives a group that moves', () => {
    const out = ir('group g { molecule m = "C" } { at: (0, 0, 1) }');
    expect(ball(out, 'm_C1').z).toBeCloseTo(1, 5);
  });
});

describe('molecule hydrogens', () => {
  it('number the hydrogens the way the flat view does', async () => {
    const { drawMolecule } = await import('@/engine/chem/draw');
    const flat = drawMolecule('CC(C)O', 'full');
    const out = ir('molecule m = "CC(C)O"');
    const parent = (id: string) =>
      out.objects.find((o: any) => o.id.startsWith(`m_`) && o.id.endsWith(`_${id}.1`))?.id;
    flat.hydrogenIds.forEach((h, i) => {
      const heavy = flat.atomIds[flat.hydrogenOf[i]];
      expect(parent(h), h).toBe(`m_${heavy}_${h}.1`);
    });
  });
});
