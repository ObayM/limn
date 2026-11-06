import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, it, expect } from 'vitest';
import { compile, compileLesson } from '@/engine/lang';
import { SPEC, SPACES, propsOf, type SpaceType } from '@/engine/lang/spec';
import { Scene } from '@/engine';
import { supportRows } from '@/engine/lang/spec/support';
import SupportPage from '@/app/[lang]/prism/(guide)/support/page';

const SCENE_FAMILIES = ['object', 'object3', 'annotation', 'circuit', 'magnet'];

const LOOP =
  '  battery B0 = (0, 0) -> (0, 4) { emf: 6 }\n  wire (0, 4) -> (3, 4)\n  wire (6, 4) -> (6, 0) -> (0, 0)\n';

function header(space: SpaceType): string {
  const state = '  param k = 1 { range: [0, 3] }\n';
  if (space === 'numberline') return `scene numberline {\n  x: [-5, 5]\n${state}`;
  if (space === 'space3')
    return `scene space3 {\n  x: [-5, 5]\n  y: [-5, 5]\n  z: [-5, 5]\n${state}`;
  if (space === 'circuit') return `scene circuit {\n  x: [-1, 7]\n  y: [-1, 5]\n${state}${LOOP}`;
  return `scene ${space} {\n  x: [-5, 5]\n  y: [-5, 5]\n${state}`;
}

const MAGNET_WIRE = 'wire W = (0, 0) { I: 1, flow: out }';

const SLOT = '  resistor R0 = (3, 4) -> (6, 4) { ohm: 3 }\n';

// one statement per construct, and the id it draws under
const SNIPPETS: Record<string, [string, string]> = {
  curve: ['curve f = x^2', 'f'],
  area: ['area a = x^2 { from: 0, to: 1 }', 'a'],
  point: ['point P = (1, 0)', 'P'],
  line: ['line l = (0, 0) -> (1, 1)', 'l'],
  label: ['label L at (1, 0) = "hi"', 'L'],
  rect: ['rect r = (0, 0) { w: 1, h: 1 }', 'r'],
  circle: ['circle c = (0, 0) { r: 1 }', 'c'],
  polygon: ['polygon g = [(0, 0), (1, 0), (0, 1)]', 'g'],
  vector: ['vector v = (0, 0) -> (1, 1)', 'v'],
  arc: ['arc a = (0, 0) { r: 1, from: 0, to: 90 }', 'a'],
  molecule: ['molecule m = "CO"', 'm_C1'],
  ptable: ['ptable t { rows: [1, 2] }', 't_H_box'],
  orbitals: ['orbitals o = "Fe"', 'o_3d_1_b'],
  tube: ['tube t = (0, 0) { liquid: blue }', 't_glass_obj'],
  reaction: ['reaction r = "[CH4:1]>>[CH4:1]" { by: 0.5 }', 'r_C1'],
  image: ['image im = (0, 0) { w: 1, h: 1, src: "/x.png", alt: "a picture" }', 'im'],
  brace: ['brace b = (0, 0) -> (1, 0) { label: "1" }', 'b'],
  dimension: ['dimension d = (0, 0) -> (1, 0) { label: "1" }', 'd'],
  slope: ['slope s = (0, 0) -> (1, 1)', 's'],
  callout: ['callout C at (1, 1) = "here" { to: (0, 0) }', 'C'],
  angle: ['angle q = [(1, 0), (0, 0), (0, 1)]', 'q'],
  highlight: ['highlight h = (0, 0) -> (1, 1)', 'h'],
  point3: ['point3 P = (1, 1, 1)', 'P'],
  segment3: ['segment3 s = (0, 0, 0) -> (1, 1, 1)', 's'],
  polygon3: ['polygon3 g = [(0, 0, 0), (1, 0, 0), (0, 1, 0)]', 'g'],
  plane3: ['plane3 p { normal: (0, 0, 1), through: (0, 0, 0) }', 'p'],
  label3: ['label3 A at (1, 1, 1) = "A"', 'A'],
  arc3: ['arc3 q = [(1, 0, 0), (0, 0, 0), (0, 1, 0)]', 'q'],
  battery: ['battery B = (3, 4) -> (6, 4) { emf: 3 }', 'B'],
  resistor: ['resistor R = (3, 4) -> (6, 4) { ohm: 3 }', 'R'],
  lamp: ['lamp L = (3, 4) -> (6, 4) { ohm: 3 }', 'L'],
  rheostat: ['rheostat Rh = (3, 4) -> (6, 4) { ohm: 3 }', 'Rh'],
  switch: ['bool on = true\n  switch S = (3, 4) -> (6, 4) { closed: on }', 'S'],
  switch2: [
    'bool on = true\n  switch2 S = (3, 4) -> (4.5, 5) -> (6, 4) { to: on }\n  resistor R = (4.5, 5) -> (5.5, 5) { ohm: 3 }\n  wire (5.5, 5) -> (6, 4)',
    'S',
  ],
  wire: ['wire W = (3, 4) -> (4.5, 4)\n  resistor R = (4.5, 4) -> (6, 4) { ohm: 3 }', 'W'],
  ammeter: ['ammeter A = (3, 4) -> (4.5, 4)\n  resistor R = (4.5, 4) -> (6, 4) { ohm: 3 }', 'A'],
  voltmeter: ['resistor R = (3, 4) -> (6, 4) { ohm: 3 }\n  voltmeter V = (3, 4) -> (6, 4)', 'V'],
  node: ['node n = (3, 4)\n  resistor R = (3, 4) -> (6, 4) { ohm: 3 }', 'n'],
  gas: ['gas g = (-4, -1) -> (4, 1)', 'g'],
  cut: ['gas g = (-4, -1) -> (4, 1)\n  cut c on g at 0', 'g'],
  field: ['field F { B: 1e-5, dir: in }', 'F'],
  magnet: ['magnet M = (-3, 0) -> (3, 0)', 'M'],
  probe: ['probe P = (1, 1) { arrow }', 'P'],
  group: ['group G { point P = (1, 0) }', 'P'],
};

const PROP_VALUES: Record<string, string> = { draw: '0.5', ghost: '{ k: [1, 2] }' };

const scenic = SPEC.filter(
  (s) => SCENE_FAMILIES.includes(s.family) || s.family === 'video' || s.keyword === 'group'
);
const placed = scenic.filter((s) => s.family !== 'video' || s.spaces);
const REFUSED = /needs .* scene|only works inside a scene/;

function source(keyword: string, space: SpaceType, snippet = SNIPPETS[keyword][0]): string {
  const stmt =
    keyword === 'group' && space === 'space3'
      ? snippet.replace('point P = (1, 0)', 'point3 P = (1, 0, 0)')
      : keyword === 'wire' && space === 'magnet'
        ? MAGNET_WIRE
        : snippet;
  const parts = SPEC.find((s) => s.keyword === keyword)?.family === 'circuit';
  const lead =
    (keyword === 'molecule' ||
      keyword === 'reaction' ||
      keyword === 'orbitals' ||
      keyword === 'ptable') &&
    space === 'plane'
      ? 'aspect: equal\n  '
      : keyword === 'tube' && space === 'plane'
        ? 'aspect: equal\n  axes: false\n  '
        : '';
  const slot = space === 'circuit' && !parts ? SLOT : '';
  return `${header(space)}${slot}  ${lead}${stmt}\n}`;
}

function withProp(stmt: string, prop: string): string {
  const lines = stmt.split('\n');
  const last = lines[lines.length - 1];
  const value = `${prop}: ${PROP_VALUES[prop]}`;
  lines[lines.length - 1] = last.endsWith('}')
    ? `${last.slice(0, -1).trimEnd()}, ${value} }`
    : `${last} { ${value} }`;
  return lines.join('\n');
}

describe('the support matrix', () => {
  it('has a snippet for every construct that draws in a scene', () => {
    for (const s of placed) expect(SNIPPETS[s.keyword], s.keyword).toBeDefined();
  });

  for (const s of placed) {
    for (const space of SPACES) {
      const works = !s.spaces || s.spaces.includes(space);
      it(`${s.keyword} in a ${space} scene ${works ? 'draws' : 'refuses'}`, () => {
        const src = source(s.keyword, space);
        if (!works) {
          expect(() => compile(src)).toThrow(REFUSED);
          return;
        }
        const ir = compile(src);
        const html = renderToStaticMarkup(React.createElement(Scene, { ir }));
        expect(html).toContain(`data-obj="${SNIPPETS[s.keyword][1]}"`);
      });
    }
  }

  for (const s of placed.filter((s) => s.family !== 'circuit')) {
    for (const p of propsOf(s).filter((p) => p.spaces)) {
      for (const space of SPACES.filter((t) => !s.spaces || s.spaces.includes(t))) {
        const works = p.spaces!.includes(space);
        it(`${p.name}: on a ${s.keyword} in a ${space} scene ${works ? 'compiles' : 'refuses'}`, () => {
          const src = source(s.keyword, space, withProp(SNIPPETS[s.keyword][0], p.name));
          if (works) expect(() => compile(src)).not.toThrow();
          else expect(() => compile(src)).toThrow(new RegExp(`${p.name}: isn't supported`));
        });
      }
    }
  }

  const inputs = SPEC.filter((s) => s.family === 'exercise' && s.spaces);
  const ASKS: Record<string, string> = {
    hotspot: 'hotspot {\n    ask "where?"\n    target circle (0, 0) { r: 1 }\n  }',
    sketch: 'sketch curve {\n    ask "draw it"\n    follows: x^2\n    over: [-1, 1]\n  }',
  };
  for (const s of inputs) {
    for (const space of SPACES) {
      const works = s.spaces!.includes(space);
      it(`a ${s.keyword} exercise over a ${space} scene ${works ? 'compiles' : 'refuses'}`, () => {
        const scene = source(
          'point',
          space === 'space3' ? 'space3' : space,
          space === 'space3' ? 'point3 P = (1, 1, 1)' : 'point P = (1, 0)'
        )
          .split('\n')
          .map((l) => `    ${l}`)
          .join('\n');
        const src = `lesson "t" {\n  slide "s" {\n    id: "s"\n${scene}\n    ${ASKS[s.keyword]}\n  }\n}`;
        if (works) expect(() => compileLesson(src)).not.toThrow();
        else expect(() => compileLesson(src)).toThrow(/needs a plane scene/);
      });
    }
  }

  it('lists where an object takes a prop that the rest refuse', () => {
    const { effects } = supportRows();
    const row = (name: string) => effects.find((e) => e.name === name)?.spaces;
    expect(row('draw: on segment3')).toContain('space3');
    expect(row('draw: on polygon3')).toContain('space3');
    expect(row('ghost: on point3')).toContain('space3');
    expect(row('draw: on point')).toContain('numberline');
    expect(row('ghost: on point')).toContain('numberline');
    expect(row('draw:')).not.toContain('space3');
  });

  it('shows the matrix on /prism/support', () => {
    const html = renderToStaticMarkup(<SupportPage />);
    for (const s of placed) expect(html).toContain(`<code>${s.keyword}</code>`);
    expect(html).toContain('<code>draw:</code>');
    expect(html.match(/refused/g)?.length).toBeGreaterThan(20);
  });
});
