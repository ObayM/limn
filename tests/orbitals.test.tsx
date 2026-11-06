import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, it, expect } from 'vitest';
import { compile } from '@/engine/lang';
import { Scene } from '@/engine';
import { evalBool } from '@/engine/runtime/eval';
import { CompileError } from '@/engine/lang/errors';
import {
  configOf,
  configText,
  defaultShow,
  diagram,
  hund,
  moment,
  parsePattern,
  parseSpecies,
  OrbitalError,
  SYMBOLS,
  unpaired,
} from '@/engine/chem/orbitals';

const sp = parseSpecies;
const text = (s: string) => configText(sp(s), false);

const GROUND: Record<string, string> = {
  H: '1s¹',
  He: '1s²',
  Li: '[He] 2s¹',
  C: '[He] 2s² 2p²',
  O: '[He] 2s² 2p⁴',
  Ne: '[He] 2s² 2p⁶',
  Na: '[Ne] 3s¹',
  Ar: '[Ne] 3s² 3p⁶',
  K: '[Ar] 4s¹',
  Ca: '[Ar] 4s²',
  Sc: '[Ar] 4s² 3d¹',
  Ti: '[Ar] 4s² 3d²',
  V: '[Ar] 4s² 3d³',
  Cr: '[Ar] 4s¹ 3d⁵',
  Mn: '[Ar] 4s² 3d⁵',
  Fe: '[Ar] 4s² 3d⁶',
  Co: '[Ar] 4s² 3d⁷',
  Ni: '[Ar] 4s² 3d⁸',
  Cu: '[Ar] 4s¹ 3d¹⁰',
  Zn: '[Ar] 4s² 3d¹⁰',
  Ga: '[Ar] 4s² 3d¹⁰ 4p¹',
  Kr: '[Ar] 4s² 3d¹⁰ 4p⁶',
};

describe('ground state configurations', () => {
  it.each(Object.entries(GROUND))('%s', (symbol, expected) => {
    expect(text(symbol)).toBe(expected);
  });

  it('counts the right number of electrons for every element from H to Kr', () => {
    SYMBOLS.forEach((symbol, i) => {
      const total = Object.values(configOf(sp(symbol))).reduce((a, b) => a + b, 0);
      expect(total, symbol).toBe(i + 1);
    });
  });

  it('writes the tex form with commas', () => {
    expect(configText(sp('Fe'), true)).toBe('\\mathrm{[Ar],\\ 4s^2,\\ 3d^6}');
    expect(configText(sp('Cu'), true)).toBe('\\mathrm{[Ar],\\ 4s^1,\\ 3d^{10}}');
  });
});

describe('ions', () => {
  it.each([
    ['Fe2+', '[Ar] 3d⁶'],
    ['Fe3+', '[Ar] 3d⁵'],
    ['Mn2+', '[Ar] 3d⁵'],
    ['Mn4+', '[Ar] 3d³'],
    ['Mn7+', '[Ar]'],
    ['Cr3+', '[Ar] 3d³'],
    ['Cu+', '[Ar] 3d¹⁰'],
    ['Cu2+', '[Ar] 3d⁹'],
    ['Zn2+', '[Ar] 3d¹⁰'],
    ['Sc3+', '[Ar]'],
    ['Ti4+', '[Ar]'],
    ['V5+', '[Ar]'],
    ['Ga3+', '[Ar] 3d¹⁰'],
    ['Na+', '[Ne]'],
    ['O2-', '[Ne]'],
    ['N3-', '[Ne]'],
    ['Cl-', '[Ar]'],
  ])('%s', (species, expected) => {
    expect(text(species)).toBe(expected);
  });

  it('refuses what it cannot make', () => {
    expect(() => sp('Xx')).toThrow(OrbitalError);
    expect(() => sp('Rb')).toThrow(/H to Kr/);
    expect(() => sp('H2+')).toThrow(/cannot lose/);
    expect(() => sp('Fe0+')).toThrow(/zero/);
    expect(() => sp('fe')).toThrow(/not a species/);
  });
});

describe('unpaired electrons and the magnetic moment', () => {
  it.each([
    ['Sc', 1],
    ['Ti', 2],
    ['V', 3],
    ['Cr', 6],
    ['Mn', 5],
    ['Fe', 4],
    ['Co', 3],
    ['Ni', 2],
    ['Cu', 1],
    ['Zn', 0],
    ['Fe2+', 4],
    ['Fe3+', 5],
    ['Mn2+', 5],
    ['Mn7+', 0],
    ['Cu+', 0],
    ['Cu2+', 1],
    ['Zn2+', 0],
    ['Cr3+', 3],
    ['Ti4+', 0],
    ['O', 2],
    ['N', 3],
  ])('%s has %i', (species, n) => {
    expect(unpaired(sp(species))).toBe(n);
  });

  it('rounds mu = sqrt(n(n+2)) the correct way', () => {
    expect(moment(sp('Fe3+'))).toBe('5.92');
    expect(moment(sp('Fe'))).toBe('4.90');
    expect(moment(sp('Cr3+'))).toBe('3.87');
    expect(moment(sp('Cu2+'))).toBe('1.73');
    expect(moment(sp('Zn'))).toBe('0.00');
  });
});

describe('the box diagram', () => {
  const cells = (species: string, show?: string[]) =>
    diagram(
      sp(species),
      show ?? defaultShow(sp(species), configOf(sp(species))),
      null,
      true
    ).shells.map((s) => [s.shell.name, s.cells.join('')]);

  it('puts the singles first, then the pairs from the left (Hund)', () => {
    expect(hund(6, 5).join('')).toBe('21111');
    expect(hund(3, 5).join('')).toBe('11100');
    expect(hund(10, 5).join('')).toBe('22222');
    expect(hund(2, 1).join('')).toBe('2');
  });

  it('draws Fe, Cr, Cu, Mn7+ and Zn2+ the way the book does', () => {
    expect(cells('Fe')).toEqual([
      ['4s', '2'],
      ['3d', '21111'],
    ]);
    expect(cells('Cr')).toEqual([
      ['4s', '1'],
      ['3d', '11111'],
    ]);
    expect(cells('Cu')).toEqual([
      ['4s', '1'],
      ['3d', '22222'],
    ]);
    expect(cells('Mn7+')).toEqual([
      ['4s', '0'],
      ['3d', '00000'],
    ]);
    expect(cells('Zn2+')).toEqual([
      ['4s', '0'],
      ['3d', '22222'],
    ]);
    expect(cells('Fe3+')).toEqual([
      ['4s', '0'],
      ['3d', '11111'],
    ]);
  });

  it('shows 4p only when it holds electrons, and the outer shell below Z 19', () => {
    expect(defaultShow(sp('Fe'), configOf(sp('Fe')))).toEqual(['4s', '3d']);
    expect(defaultShow(sp('Ga'), configOf(sp('Ga')))).toEqual(['4s', '3d', '4p']);
    expect(defaultShow(sp('Ga3+'), configOf(sp('Ga3+')))).toEqual(['4s', '3d']);
    expect(defaultShow(sp('O'), configOf(sp('O')))).toEqual(['2s', '2p']);
    expect(defaultShow(sp('Na'), configOf(sp('Na')))).toEqual(['3s']);
    expect(defaultShow(sp('H'), configOf(sp('H')))).toEqual(['1s']);
  });

  it('draws the noble gas core only when the inner shells are hidden and full', () => {
    expect(diagram(sp('Fe'), ['4s', '3d'], null, true).core).toBe('Ar');
    expect(diagram(sp('O'), ['2s', '2p'], null, true).core).toBe('He');
    expect(diagram(sp('H'), ['1s'], null, true).core).toBeNull();
    expect(diagram(sp('Fe'), ['4s', '3d'], null, false).core).toBeNull();
    expect(diagram(sp('Fe'), ['3p', '4s', '3d'], null, true).core).toBe('Ne');
  });

  it('ranks the electrons: filling goes up arrows first, ionization takes 4s first', () => {
    const d = diagram(sp('Fe'), ['4s', '3d'], null, true);
    const all = d.shells.flatMap((s) => s.electrons.map((e) => ({ s: s.shell.name, ...e })));
    expect(all.map((e) => e.fill)).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
    const byIon = [...all].sort((a, b) => a.ion - b.ion);
    expect(byIon.slice(0, 2).map((e) => e.s)).toEqual(['4s', '4s']);
    expect(byIon[2]).toMatchObject({ s: '3d', box: 0, up: false });
    expect(byIon[3]).toMatchObject({ s: '3d', box: 4, up: true });
  });
});

describe('the boxes pattern', () => {
  it('reads empty, up, pair and down', () => {
    expect([...parsePattern('4s:2 3d:012d0')]).toEqual([
      ['4s', ['2']],
      ['3d', ['0', '1', '2', 'd', '0']],
    ]);
  });

  it.each([
    ['3d:2200', /5 boxes, but 4/],
    ['4s:22', /1 box, but 2/],
    ['3d:2x000', /0 \(empty\)/],
    ['3x:11111', /not a subshell/],
    ['3d', /should look like/],
    ['3d:11111 3d:00000', /twice/],
    ['', /at least one/],
    ['2d:11111', /not a subshell/],
  ])('refuses %j', (text, message) => {
    expect(() => parsePattern(text)).toThrow(message);
  });
});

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
const arrows = (out: any) => out.objects.filter((o: any) => o.type === 'vector');
const ids = (out: any) => out.objects.map((o: any) => o.id);

describe('orbitals in a scene', () => {
  it('draws Fe as boxes, arrows, labels and a core', () => {
    const out = ir('orbitals fe = "Fe"');
    expect(out.objects.filter((o: any) => o.type === 'rect')).toHaveLength(6);
    expect(arrows(out)).toHaveLength(8);
    expect(arrows(out).filter((o: any) => o.y2 < o.y1)).toHaveLength(2);
    expect(out.objects.filter((o: any) => o.type === 'label').map((o: any) => o.text)).toEqual([
      '\\mathrm{4s^{2}}',
      '\\mathrm{3d^{6}}',
      '\\mathrm{[Ar]}',
    ]);
    expect(ids(out)).toContain('fe_3d_5_b');
  });

  it('draws a pair as two arrows side by side and a single one in the middle', () => {
    const out = ir('orbitals fe = "Fe" { size: 2 }');
    const x = (id: string) => arrows(out).find((o: any) => o.id === id).x1;
    const box = out.objects.find((o: any) => o.id === 'fe_3d_1_b').x;
    expect(x('fe_3d_1_u')).toBeCloseTo(box + 0.64);
    expect(x('fe_3d_1_d')).toBeCloseTo(box + 1.36);
    expect(x('fe_3d_3_u')).toBeCloseTo(box + 4 + 1);
  });

  it('draws nothing for the electrons an ion lost, and keeps the empty boxes', () => {
    const out = ir('orbitals mn = "Mn7+"');
    expect(arrows(out)).toHaveLength(0);
    expect(out.objects.filter((o: any) => o.type === 'rect')).toHaveLength(6);
  });

  it('names the parts', () => {
    const out = ir('orbitals fe = "Fe"');
    const group = (g: string) =>
      out.objects.filter((o: any) => o.group?.includes(g)).map((o: any) => o.id);
    expect(group('fe')).toHaveLength(out.objects.length);
    expect(group('fe_4s').sort()).toEqual(['fe_4s_1_b', 'fe_4s_1_d', 'fe_4s_1_u', 'fe_4s_lbl']);
    expect(group('fe_3d_1')).toEqual(['fe_3d_1_b', 'fe_3d_1_u', 'fe_3d_1_d']);
    expect(group('fe_core')).toEqual(['fe_core_lbl']);
    expect(group('fe_unpaired').filter((i: string) => i.endsWith('_b'))).toEqual([
      'fe_3d_2_b',
      'fe_3d_3_b',
      'fe_3d_4_b',
      'fe_3d_5_b',
    ]);
  });

  it('lets a step point at a part', () => {
    expect(() =>
      ir(
        'orbitals fe = "Fe"\n  step "unpaired" { indicate: fe_unpaired }\n  step "core" { focus: fe_core }'
      )
    ).not.toThrow();
  });

  it('can switch the core and the labels off', () => {
    const out = ir('orbitals fe = "Fe" { core: false, labels: false }');
    expect(out.objects.filter((o: any) => o.type === 'label')).toHaveLength(0);
  });

  it('shows what it is told to, empty or not', () => {
    const out = ir('orbitals o = "O" { shells: "2p" }');
    expect(out.objects.filter((o: any) => o.type === 'rect')).toHaveLength(3);
    expect(arrows(out)).toHaveLength(4);
    expect(out.objects.some((o: any) => o.id === 'o_core_lbl')).toBe(true);
  });

  it('draws a pattern you give, even a wrong one', () => {
    const out = ir('orbitals x = "Fe" { boxes: "4s:2 3d:22000" }');
    expect(arrows(out)).toHaveLength(2 + 4);
    const bad = ir('orbitals x = "Fe" { boxes: "3d:11d11" }');
    expect(arrows(bad).filter((o: any) => o.y2 < o.y1)).toHaveLength(1);
  });

  it('drives the arrows from fill and remove', () => {
    const out = ir('param n = 0 { range: [0, 8], step: 1 }\n  orbitals fe = "Fe" { fill: n }');
    const a = arrows(out);
    expect(a).toHaveLength(8);
    expect(a.every((o: any) => o.alpha)).toBe(true);
    const gone = ir('param n = 0 { range: [0, 8], step: 1 }\n  orbitals fe = "Fe" { remove: n }');
    expect(arrows(gone)).toHaveLength(8);
  });

  it('marks the arrows a count can switch with how far they drop', () => {
    const live = ir(
      'param n = 0 { range: [0, 8], step: 1 }\n  orbitals fe = "Fe" { fill: n, size: 2 }'
    );
    for (const a of arrows(live)) expect(a.drop).toBeCloseTo(1);
    expect(arrows(ir('orbitals fe = "Fe"')).some((a: any) => a.drop !== undefined)).toBe(false);
  });

  it('keeps an arrow mounted at alpha 0 so it can move in, and still drops other objects', () => {
    const out = ir(
      'param n = 0 { range: [0, 8], step: 1 }\n  orbitals fe = "Fe" { fill: n }\n  point p = (0, 0) { alpha: n }'
    );
    const markup = renderToStaticMarkup(React.createElement(Scene, { ir: out }));
    const arrow = markup.match(/<g[^>]*data-obj="fe_4s_1_u"[^>]*>/)?.[0] ?? '';
    expect(arrow).toContain('opacity="0"');
    expect(markup).toMatch(/data-obj="fe_4s_1_u"[\s\S]*?<g class="scene-settle"/);
    expect(markup).not.toContain('data-obj="p"');
    const full = renderToStaticMarkup(React.createElement(Scene, { ir: out, initial: { n: 8 } }));
    expect(full).toMatch(/<g class="scene-settle" style="transform:none"/);
  });

  it('folds fill and remove when they are plain numbers', () => {
    const out = ir('orbitals fe = "Fe" { fill: 3 }');
    expect(arrows(out)).toHaveLength(3);
    const lost = ir('orbitals fe = "Fe" { remove: 3 }');
    expect(arrows(lost)).toHaveLength(5);
    expect(lost.objects.filter((o: any) => o.type === 'label')[1].text).toBe('\\mathrm{3d^{5}}');
    expect(arrows(ir('orbitals fe = "Fe" { fill: 3, remove: 2 }'))).toHaveLength(1);
  });

  it('fills and empties in the order the book teaches', () => {
    const present = (props: string) =>
      arrows(ir(`orbitals fe = "Fe" { ${props} }`)).map((o: any) => o.id);
    expect(present('fill: 2')).toEqual(['fe_4s_1_u', 'fe_4s_1_d']);
    expect(present('fill: 5')).toEqual([
      'fe_4s_1_u',
      'fe_4s_1_d',
      'fe_3d_1_u',
      'fe_3d_2_u',
      'fe_3d_3_u',
    ]);
    expect(present('remove: 2')).toEqual([
      'fe_3d_1_u',
      'fe_3d_1_d',
      'fe_3d_2_u',
      'fe_3d_3_u',
      'fe_3d_4_u',
      'fe_3d_5_u',
    ]);
    expect(present('remove: 3')).not.toContain('fe_3d_1_d');
  });

  it('reads the species in labels', () => {
    const out = ir(
      'orbitals fe = "Fe3+"\n  label at (0, 3) = "{config(fe)} {unpaired(fe)} {moment(fe)}"',
      'aspect: equal'
    );
    const label = out.objects.find(
      (o: any) => o.type === 'label' && o.id !== 'fe_core_lbl' && !o.id.startsWith('fe_')
    );
    expect(label.text).toBe('[Ar] 3d⁵ 5 5.92');
    const tex = ir('orbitals fe = "Fe"\n  label at (0, 3) = "{config(fe)}" { tex }');
    expect(tex.objects.at(-1).text).toBe('\\mathrm{[Ar],\\ 4s^2,\\ 3d^6}');
  });

  it('draws in SSR', () => {
    const out = html('orbitals fe = "Fe" { at: (0, 1) }');
    expect(out).toContain('data-obj="fe_3d_1_b"');
    expect(out).toContain('data-obj="fe_3d_1_u"');
  });
});

describe('orbitals show', () => {
  it('hides the whole diagram until the expression holds', () => {
    const src = 'param k = 0 { range: [0, 1], step: 1 }\n  orbitals fe = "Fe" { show: k > 0 }';
    const out = ir(src);
    expect(out.objects.length).toBeGreaterThan(0);
    expect(out.objects.every((o: any) => o.visibleIf)).toBe(true);
    expect(evalBool(out.objects[0].visibleIf, { k: 0 })).toBe(false);
    expect(evalBool(out.objects[0].visibleIf, { k: 1 })).toBe(true);
  });
});

describe('orbitals errors', () => {
  it('needs aspect: equal', () => {
    expect(fails(scene('orbitals fe = "Fe"', '').replace('  \n', '')).message).toMatch(
      /aspect: equal/
    );
  });

  it('points at the column of a bad species', () => {
    const e = fails(scene('orbitals fe = "Xx2+"'));
    expect(e.message).toMatch(/no element "Xx"/);
    expect(e.col).toBeGreaterThan(0);
    expect(fails(scene('orbitals fe = "Rb"')).message).toMatch(/H to Kr/);
    expect(fails(scene('orbitals h = "H3+"')).message).toMatch(/cannot lose/);
  });

  it.each([
    ['a bad box count', 'orbitals x = "Fe" { boxes: "3d:2200" }', /5 boxes/],
    [
      'a pattern outside shells',
      'orbitals x = "Fe" { shells: "4s", boxes: "3d:22222" }',
      /not in shells/,
    ],
    ['a pattern with fill', 'orbitals x = "Fe" { boxes: "3d:22222", fill: 2 }', /cannot take fill/],
    ['a bad subshell', 'orbitals x = "Fe" { shells: "3f" }', /not a subshell/],
    ['a subshell twice', 'orbitals x = "Fe" { shells: "3d 3d" }', /twice/],
    ['zero size', 'orbitals x = "Fe" { size: 0 }', /above zero/],
    ['an unknown prop', 'orbitals x = "Fe" { sizee: 1 }', /sizee/],
    ['a label with no orbitals', 'label at (0, 0) = "{config(q)}"', /no orbitals "q"/],
  ])('refuses %s', (_name, body, message) => {
    expect(fails(scene(body)).message).toMatch(message);
  });

  it('refuses a space that is not a plane', () => {
    expect(
      fails('scene space3 {\n  x: [-2, 2]\n  y: [-2, 2]\n  z: [-2, 2]\n  orbitals fe = "Fe"\n}')
        .message
    ).toMatch(/needs .* scene|only works inside a scene/);
  });
});
