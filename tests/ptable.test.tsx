import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, it, expect } from 'vitest';
import { compile, compileLesson } from '@/engine/lang';
import { Scene } from '@/engine';
import { SceneRoot } from '@/engine/runtime/Scene';
import SvgRenderer from '@/engine/renderers/svg/SvgRenderer';
import { CompileError } from '@/engine/lang/errors';
import { lessonSchema } from '@/engine/ir/lesson';
import { exercises } from '@/components/lesson/exercises';
import { ELEMENTS, GROUP_NAMES, SERIES, placeOf, placeOfSymbol } from '@/engine/chem/elements';
import { SYMBOLS } from '@/engine/chem/orbitals';

const scene = (body: string, head = 'aspect: equal') =>
  `scene plane {\n  x: [-10, 10]\n  y: [-6, 6]\n  ${head}\n  ${body}\n}`;
const ir = (body: string, head?: string) => compile(scene(body, head)) as any;
const fails = (src: string) => {
  try {
    compile(src);
  } catch (e) {
    return e as CompileError;
  }
  throw new Error('compiled');
};
const boxes = (out: any) => out.objects.filter((o: any) => o.id.endsWith('_box'));
const box = (out: any, sym: string) => out.objects.find((o: any) => o.id === `t_${sym}_box`);

describe('the element table', () => {
  it('has 118 symbols, the first 36 shared with orbitals', () => {
    expect(ELEMENTS).toHaveLength(118);
    expect(new Set(ELEMENTS).size).toBe(118);
    expect(SYMBOLS).toEqual(ELEMENTS.slice(0, 36));
  });

  it.each([
    ['H', 1, 1, 's'],
    ['He', 1, 18, 'p'],
    ['Li', 2, 1, 's'],
    ['B', 2, 13, 'p'],
    ['Na', 3, 1, 's'],
    ['Ar', 3, 18, 'p'],
    ['K', 4, 1, 's'],
    ['Sc', 4, 3, 'd'],
    ['Fe', 4, 8, 'd'],
    ['Co', 4, 9, 'd'],
    ['Ni', 4, 10, 'd'],
    ['Cu', 4, 11, 'd'],
    ['Zn', 4, 12, 'd'],
    ['Ga', 4, 13, 'p'],
    ['Kr', 4, 18, 'p'],
    ['Y', 5, 3, 'd'],
    ['Cd', 5, 12, 'd'],
    ['Xe', 5, 18, 'p'],
    ['Ba', 6, 2, 's'],
    ['La', 6, 3, 'd'],
    ['Hf', 6, 4, 'd'],
    ['Hg', 6, 12, 'd'],
    ['Rn', 6, 18, 'p'],
    ['Ac', 7, 3, 'd'],
    ['Rf', 7, 4, 'd'],
    ['Cn', 7, 12, 'd'],
    ['Og', 7, 18, 'p'],
  ])('%s sits in period %i group %i, block %s', (symbol, period, group, block) => {
    expect(placeOfSymbol(symbol)).toMatchObject({ period, group, block });
  });

  it('puts Ce to Lu and Th to Lr in the f rows', () => {
    expect(placeOfSymbol('Ce')).toMatchObject({ period: 6, group: null, block: 'f', slot: 0 });
    expect(placeOfSymbol('Lu')).toMatchObject({ period: 6, block: 'f', slot: 13 });
    expect(placeOfSymbol('Th')).toMatchObject({ period: 7, block: 'f', slot: 0 });
    expect(placeOfSymbol('Lr')).toMatchObject({ period: 7, block: 'f', slot: 13 });
  });

  it('never puts two elements on one cell', () => {
    const seen = new Set<string>();
    for (let z = 1; z <= 118; z++) {
      const p = placeOf(z);
      const key = `${p.period}/${p.group ?? `f${p.slot}`}`;
      expect(seen.has(key), `${p.symbol} ${key}`).toBe(false);
      seen.add(key);
    }
  });

  it('knows the book series and the group names', () => {
    expect(SERIES.map((s) => s.length)).toEqual([10, 10, 10, 10]);
    expect(GROUP_NAMES.slice(2, 12)).toEqual([
      'IIIB',
      'IVB',
      'VB',
      'VIB',
      'VIIB',
      'VIII',
      'VIII',
      'VIII',
      'IB',
      'IIB',
    ]);
    expect(GROUP_NAMES[0]).toBe('IA');
    expect(GROUP_NAMES[17]).toBe('0');
  });
});

describe('ptable', () => {
  it('draws the whole table as 118 cells, minus the f block', () => {
    const out = ir('ptable t');
    expect(boxes(out)).toHaveLength(118 - 28);
    expect(out.objects.some((o: any) => o.id === 't_Fe_sym' && o.text === 'Fe')).toBe(true);
  });

  it('puts a cell at its group and period, one size apart', () => {
    const out = ir('ptable t { size: 1, at: (0, 0) }');
    expect(box(out, 'Fe').x - box(out, 'Mn').x).toBe(1);
    expect(box(out, 'Mn').y).toBe(box(out, 'Fe').y);
    expect(box(out, 'Fe').y - box(out, 'Kr').y).toBe(0);
    expect(box(out, 'Ca').y - box(out, 'Sr').y).toBe(1);
    expect(box(out, 'H').x).toBe(box(out, 'Li').x);
    expect(box(out, 'He').x - box(out, 'H').x).toBe(17);
  });

  it('slices by periods and groups', () => {
    const out = ir('ptable t { rows: [4, 5], cols: [3, 12] }');
    expect(boxes(out)).toHaveLength(20);
    expect(box(out, 'Sc')).toBeDefined();
    expect(box(out, 'Cd')).toBeDefined();
    expect(box(out, 'K')).toBeUndefined();
    expect(box(out, 'Ga')).toBeUndefined();
  });

  it('centres the drawing on at', () => {
    const out = ir('ptable t { rows: [4, 4], cols: [3, 12], at: (2, 3) }');
    const xs = boxes(out).map((o: any) => o.x);
    const ys = boxes(out).map((o: any) => o.y);
    expect((Math.min(...xs) + Math.max(...xs) + 1) / 2).toBeCloseTo(2);
    expect(ys[0] + 0.5).toBeCloseTo(3);
  });

  it('names the parts', () => {
    const out = ir('ptable t');
    const group = (g: string) =>
      out.objects.filter((o: any) => o.id.endsWith('_box') && o.group.includes(g));
    expect(group('t')).toHaveLength(90);
    expect(group('t_Fe')).toHaveLength(1);
    expect(group('t_period4')).toHaveLength(18);
    expect(group('t_group8')).toHaveLength(4);
    expect(group('t_groupVIII')).toHaveLength(12);
    expect(group('t_d')).toHaveLength(40);
    expect(group('t_series1')).toHaveLength(10);
    expect(group('t_series3')).toHaveLength(10);
    expect(group('t_series4')).toHaveLength(10);
  });

  it('adds tints, numbers, headers and the f rows on request', () => {
    const out = ir('ptable t { blocks, z, groups, f }');
    expect(out.objects.filter((o: any) => o.id.endsWith('_tint'))).toHaveLength(118);
    expect(out.objects.find((o: any) => o.id === 't_Fe_z').text).toBe('26');
    expect(
      out.objects.filter((o: any) => o.id.startsWith('t_head') && o.type === 'label')
    ).toHaveLength(16);
    expect(out.objects.find((o: any) => o.id === 't_headVIII').text).toBe('VIII');
    expect(out.objects.find((o: any) => o.id === 't_headIIIB' || o.id === 't_head3').text).toBe(
      'IIIB'
    );
    const lan = out.objects.find((o: any) => o.id === 't_Ce_box');
    const act = out.objects.find((o: any) => o.id === 't_Th_box');
    expect(lan.x).toBe(box(out, 'Sc').x);
    expect(lan.y).toBeLessThan(box(out, 'Fr').y - 1);
    expect(act.y).toBeLessThan(lan.y);
    expect(
      out.objects.filter((o: any) => o.group.includes('t_lanthanides') && o.id.endsWith('_box'))
    ).toHaveLength(14);
  });

  it('writes VIII once over its columns, or on the one that is left', () => {
    const slice = ir('ptable t { cols: [8, 9], groups }');
    expect(slice.objects.filter((o: any) => o.text === 'VIII')).toHaveLength(1);
    expect(slice.objects.some((o: any) => o.id === 't_headVIII_line')).toBe(true);
  });

  it('draws in SSR', () => {
    const html = renderToStaticMarkup(
      React.createElement(Scene, { ir: ir('ptable t { rows: [4, 4], cols: [3, 12], blocks, z }') })
    );
    expect(html).toContain('data-obj="t_Fe_box"');
    expect(html).toContain('data-obj="t_Fe_sym"');
  });

  describe('header size', () => {
    const dblock = 'ptable t { rows: [4, 5], cols: [3, 12], size: 1, z, groups, blocks }';
    const headers = (width: number) => {
      const out = compile(
        'scene plane {\n  x: [-5.4, 5.4]\n  y: [-3, 3]\n  aspect: equal\n  axes: false\n  ' +
          dblock +
          '\n}'
      ) as any;
      const html = renderToStaticMarkup(
        <SceneRoot ir={out}>
          <SvgRenderer ir={out} frame={[width, 300]} />
        </SceneRoot>
      );
      const cell = width / 10.8;
      const found = [
        ...html.matchAll(
          /data-obj="t_head(\w+)"[\s\S]*?<text[^>]*font-size="([\d.]+)"[^>]*>([^<]*)</g
        ),
      ];
      return { cell, found: found.map((m) => ({ id: m[1], size: Number(m[2]), text: m[3] })) };
    };

    it('keeps the group names apart on a phone', () => {
      const { cell, found } = headers(322);
      expect(found.length).toBe(8);
      for (const h of found.filter((f) => f.id !== 'VIII')) {
        expect(h.size, h.text).toBeLessThan(14);
        expect(h.size * h.text.length * 0.62, h.text).toBeLessThanOrEqual(cell - 2);
      }
    });

    it('keeps the old size when the cells are wide', () => {
      const { found } = headers(640);
      for (const h of found) expect(h.size, h.text).toBe(14);
    });
  });

  it('lets a step point at a cell, a row, a column or a series', () => {
    expect(() =>
      ir(
        'ptable t\n  step "a" { indicate: t_Fe }\n  step "b" { indicate: t_period4 }\n  step "c" { focus: t_group8 }\n  step "d" { indicate: t_series1 }'
      )
    ).not.toThrow();
  });
});

describe('ptable errors', () => {
  it.each([
    ['rows out of range', 'ptable t { rows: [0, 4] }', /1 to 7/],
    ['cols out of range', 'ptable t { cols: [3, 19] }', /1 to 18/],
    ['rows the wrong way round', 'ptable t { rows: [5, 4] }', /first before last/],
    ['rows that are not a pair', 'ptable t { rows: [4] }', /\[first, last\]/],
    ['zero size', 'ptable t { size: 0 }', /above zero/],
    ['an unknown prop', 'ptable t { sizee: 1 }', /sizee/],
    ['nothing left to draw', 'ptable t { rows: [1, 1], cols: [3, 12] }', /no element/],
  ])('refuses %s', (_name, body, message) => {
    expect(fails(scene(body)).message).toMatch(message);
  });

  it('needs aspect: equal', () => {
    expect(fails(scene('ptable t', '').replace('  \n', '')).message).toMatch(/aspect: equal/);
  });

  it('only draws in a plane scene', () => {
    expect(
      fails('scene space3 {\n  x: [-2, 2]\n  y: [-2, 2]\n  z: [-2, 2]\n  ptable t\n}').message
    ).toMatch(/needs .* scene|only works inside a scene/);
  });
});

const lesson = (target: string) =>
  lessonSchema.parse(
    compileLesson(`lesson "L" {
  slide "s" {
    id: "s"
    scene plane {
      x: [-10, 10]
      y: [-6, 6]
      aspect: equal
      ptable t { rows: [4, 5], cols: [3, 12], size: 1 }
    }
    hotspot {
      ask "Tap iron."
      target ${target}
    }
  }
}`)
  ).slides[0];

describe('hotspot on a ptable', () => {
  const reg = exercises.hotspot as any;

  it('turns a cell into the rectangle to tap', () => {
    const slide = lesson('part t_Fe');
    expect(slide.exercise).toMatchObject({
      kind: 'hotspot',
      target: { kind: 'rect', w: 1, h: 1 },
    });
    const fe = (slide.scene!.objects as any[]).find((o) => o.id === 't_Fe_box');
    expect(slide.exercise).toMatchObject({ target: { x: fe.x, y: fe.y } });
  });

  it('is right on the cell and wrong on its neighbours', () => {
    const slide = lesson('part t_Fe');
    const fe = (slide.scene!.objects as any[]).find((o) => o.id === 't_Fe_box');
    expect(reg.check(slide, [fe.x + 0.5, fe.y + 0.5])).toBe(true);
    expect(reg.check(slide, [fe.x - 0.5, fe.y + 0.5])).toBe(false);
    expect(reg.check(slide, [fe.x + 1.5, fe.y + 0.5])).toBe(false);
    expect(reg.check(slide, [fe.x + 0.5, fe.y + 1.5])).toBe(false);
    expect(reg.check(slide, reg.solution(slide))).toBe(true);
  });

  it('takes a whole row, column or series as the target', () => {
    const series = lesson('part t_series1');
    expect(series.exercise).toMatchObject({ target: { w: 10, h: 1 } });
    const column = lesson('part t_group8');
    expect(column.exercise).toMatchObject({ target: { w: 1, h: 2 } });
    const block = lesson('part t_groupVIII');
    expect(block.exercise).toMatchObject({ target: { w: 3, h: 2 } });
  });

  it('refuses a part that is not on the scene', () => {
    expect(() => lesson('part t_Xx')).toThrow(/no rectangle of that name/);
    expect(() => lesson('part t_K')).toThrow(/no rectangle of that name/);
  });
});
