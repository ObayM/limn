import React from 'react';
import { readFileSync } from 'node:fs';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, it, expect } from 'vitest';
import { compile, compileLesson } from '@/engine/lang';
import { Scene } from '@/engine';
import { CompileError } from '@/engine/lang/errors';
import { lessonSchema } from '@/engine/ir/lesson';
import { exercises } from '@/components/lesson/exercises';
import { SPEC } from '@/engine/lang/spec';
import {
  TUBE_COLOURS,
  isTubeColour,
  speckles,
  stripBottom,
  tubeBoxes,
  tubeGeometry,
} from '@/engine/chem/tube';

const scene = (body: string, head = 'aspect: equal\n  axes: false') =>
  `scene plane {\n  x: [-6, 6]\n  y: [-2, 7]\n  ${head}\n  ${body}\n}`;
const ir = (body: string, head?: string) => compile(scene(body, head)) as any;
const fails = (src: string) => {
  try {
    compile(src);
  } catch (e) {
    return e as CompileError;
  }
  throw new Error('compiled');
};
const html = (out: unknown) => renderToStaticMarkup(React.createElement(Scene, { ir: out as any }));
const piece = (out: any, id: string, name: string) =>
  out.objects.find((o: any) => o.id === `${id}_${name}_obj`);

const EVERYTHING = `
  param k = 0.5 { range: [0, 1] }
  bool on = true
  tube a = (-4.5, 0) {
    size: 4, liquid: yellow, level: k, turn: green, mix: k,
    solid: white, amount: k, settled: on, bubbles: on,
    vapour: reddishbrown, fumes: k, ring: brown, ringed: on,
    heat: on, label: "$\\mathrm{AgNO_3}$", under: "tube a"
  }
  tube b = (-1.5, 0) { liquid: colourless, strip: white, stripTurn: black, stripMix: k }
  tube c = (1.5, 0) { liquid: colourless, to: a }
  tube d = (4.5, 0) { liquid: colourless, dropper: on }
`;

describe('the palette', () => {
  it('names sixteen colours, each one a token in the stylesheet with its own value', () => {
    expect(TUBE_COLOURS).toHaveLength(16);
    const css = readFileSync('src/app/globals.css', 'utf8');
    const values = TUBE_COLOURS.map(
      (c) => css.match(new RegExp(`--obs-${c}:\\s*(#[0-9a-f]{6})`))?.[1]
    );
    expect(values.every(Boolean)).toBe(true);
    expect(new Set(values).size).toBe(TUBE_COLOURS.length);
  });

  it('knows a colour from a word', () => {
    expect(isTubeColour('orange')).toBe(true);
    expect(isTubeColour('olive')).toBe(false);
  });
});

describe('the geometry', () => {
  it('keeps the interior inside the glass and the surface inside the tube', () => {
    const g = tubeGeometry(4);
    expect(g.inner).toBeLessThan(g.outer);
    expect(g.surface(0)).toBe(g.floor);
    expect(g.surface(1)).toBeLessThan(g.mouth);
    expect(g.surface(-3)).toBe(g.surface(0));
    expect(g.surface(9)).toBe(g.surface(1));
  });

  it('keeps a strip above the liquid', () => {
    const g = tubeGeometry(4);
    expect(stripBottom(g, 0.8)).toBeGreaterThan(g.surface(0.8));
  });

  it('gives each part of a tube a place to tap, and none for a part it does not have', () => {
    const boxes = tubeBoxes(
      4,
      { liquid: true, solid: false, vapour: true, ring: false, strip: false },
      0.5
    );
    expect(boxes.tube).not.toBeNull();
    expect(boxes.liquid).not.toBeNull();
    expect(boxes.vapour).not.toBeNull();
    expect(boxes.solid).toBeNull();
    expect(boxes.ring).toBeNull();
    expect(boxes.liquid!.y1).toBeCloseTo(boxes.vapour!.y0, 6);
  });

  it('scatters the same speckles every time', () => {
    expect(speckles(30)).toEqual(speckles(30));
    const dots = speckles(30);
    expect(dots.every((d) => d.u >= 0 && d.u <= 1 && d.v >= 0 && d.v <= 1)).toBe(true);
  });
});

describe('compiling a tube', () => {
  it('takes every prop and draws a piece for each one', () => {
    const out = ir(EVERYTHING);
    const pieces = out.objects.filter((o: any) => o.type === 'tube');
    expect(pieces.map((o: any) => o.id)).toEqual([
      'a_flame_obj',
      'a_liquid_obj',
      'a_solid_obj',
      'a_ring_obj',
      'a_vapour_obj',
      'a_glass_obj',
      'b_liquid_obj',
      'b_glass_obj',
      'b_strip_obj',
      'c_liquid_obj',
      'c_glass_obj',
      'c_delivery_obj',
      'd_liquid_obj',
      'd_glass_obj',
      'd_dropper_obj',
    ]);
    expect(piece(out, 'a', 'liquid')).toMatchObject({ liquid: 'yellow', turn: 'green' });
    expect(piece(out, 'a', 'solid')).toMatchObject({ solid: 'white' });
    expect(piece(out, 'a', 'vapour')).toMatchObject({ vapour: 'reddishbrown' });
    expect(piece(out, 'a', 'ring')).toMatchObject({ ring: 'brown' });
    expect(piece(out, 'b', 'strip')).toMatchObject({ strip: 'white', stripTurn: 'black' });
  });

  it('defaults the size, the level and what a precipitate does', () => {
    const out = ir('tube a = (0, 0) { liquid: blue, solid: white }');
    expect(piece(out, 'a', 'glass').size).toBe(4);
    expect(piece(out, 'a', 'liquid').level).toBe(0.6);
    expect(piece(out, 'a', 'solid')).toMatchObject({ amount: 1, settled: 0 });
  });

  it('keeps the expressions live', () => {
    const out = ir('param k = 0 { range: [0, 1] }\n  tube a = (0, 0) { liquid: blue, level: k }');
    expect(piece(out, 'a', 'liquid').level).toMatchObject({ k: 'id', name: 'k' });
  });

  it('puts each part in a group of its own, under the tube', () => {
    const out = ir(EVERYTHING);
    expect(piece(out, 'a', 'liquid').group).toEqual(['a', 'a_liquid']);
    expect(piece(out, 'a', 'solid').group).toEqual(['a', 'a_solid']);
    expect(piece(out, 'a', 'vapour').group).toEqual(['a', 'a_vapour']);
    expect(piece(out, 'a', 'ring').group).toEqual(['a', 'a_ring']);
    expect(piece(out, 'b', 'strip').group).toEqual(['b', 'b_strip']);
    expect(piece(out, 'a', 'glass').group).toEqual(['a']);
  });

  it('writes the labels as text, or as a formula when it is one', () => {
    const out = ir(EVERYTHING);
    const label = out.objects.find((o: any) => o.id === 'a_label');
    const under = out.objects.find((o: any) => o.id === 'a_under');
    expect(label).toMatchObject({ tex: true, text: '\\mathrm{AgNO_3}', anchor: 'middle' });
    expect(under.tex).toBeUndefined();
    expect(under.text).toBe('tube a');
    expect(label.y).toBeGreaterThan(4);
    expect(under.y).toBeLessThan(0);
  });

  it('lets a tube deliver into one declared after it', () => {
    const out = ir(
      'tube a = (-3, 0) { liquid: blue, to: b }\n  tube b = (3, 1) { liquid: colourless, size: 3 }'
    );
    expect(piece(out, 'a', 'delivery').to).toEqual({ x: 3, y: 1, size: 3 });
  });

  it('stays the same for a scene with nothing on a tube', () => {
    const out = ir('tube a = (0, 0)');
    const pieces = out.objects.filter((o: any) => o.type === 'tube');
    expect(pieces.map((o: any) => o.piece)).toEqual(['glass']);
  });
});

describe('what a tube refuses', () => {
  const tube = (props: string) => scene(`tube a = (0, 0) { ${props} }`);

  it('names the nearest colour when one is not in the palette', () => {
    const e = fails(tube('liquid: orang'));
    expect(e.message).toMatch(/liquid: "orang" is not a colour a tube can show/);
    expect(e.message).toMatch(/did you mean "orange"/);
    expect(fails(tube('liquid: blue, solid: "lilac"')).message).toMatch(/solid: "lilac"/);
    expect(fails(tube('liquid: blue, turn: grene, mix: 1')).message).toMatch(
      /did you mean "green"/
    );
    expect(() => compile(tube('liquid: "orange"'))).not.toThrow();
  });

  it('checks every colour prop, not only the liquid', () => {
    for (const key of ['solid', 'vapour', 'strip']) {
      expect(fails(tube(`${key}: ochre`)).message, key).toMatch(new RegExp(`${key}: "ochre"`));
    }
    expect(fails(tube('liquid: blue, ring: ochre')).message).toMatch(/ring: "ochre"/);
    expect(fails(tube('strip: white, stripTurn: ochre, stripMix: 1')).message).toMatch(
      /stripTurn: "ochre"/
    );
  });

  it('refuses a delivery to a tube that is not there', () => {
    const e = fails(scene('tube a = (0, 0) { to: bee }\n  tube b = (3, 0)'));
    expect(e.message).toMatch(/no tube "bee"/);
    expect(e.message).toMatch(/did you mean "b"/);
    expect(e.line).toBe(6);
  });

  it('refuses a delivery into itself', () => {
    expect(fails(tube('to: a')).message).toMatch(/cannot deliver into itself/);
  });

  it('refuses a stopper and an open mouth at once', () => {
    const src = scene('tube a = (0, 0) { to: b, dropper }\n  tube b = (3, 0)');
    expect(fails(src).message).toMatch(/stopper/);
  });

  it('needs aspect: equal and axes: false', () => {
    expect(fails(tube('liquid: blue').replace('aspect: equal\n  ', '')).message).toMatch(
      /aspect: equal/
    );
    expect(fails(tube('liquid: blue').replace('axes: false', 'axes')).message).toMatch(
      /axes: false/
    );
    expect(fails(tube('liquid: blue').replace('  axes: false\n', '')).message).toMatch(
      /axes: false/
    );
  });

  it('only draws in a plane', () => {
    expect(fails('scene numberline {\n  x: [-5, 5]\n  tube a = (0, 0)\n}').message).toMatch(
      /needs .* scene/
    );
    expect(
      fails('scene space3 {\n  x: [-2, 2]\n  y: [-2, 2]\n  z: [-2, 2]\n  tube a = (0, 0)\n}')
        .message
    ).toMatch(/needs .* scene/);
  });

  it('refuses a change with nothing to change', () => {
    expect(fails(tube('liquid: blue, turn: green')).message).toMatch(/needs mix/);
    expect(fails(tube('liquid: blue, mix: 0.5')).message).toMatch(
      /mix: only means something with turn/
    );
    expect(fails(tube('turn: green, mix: 1')).message).toMatch(
      /turn: only means something with liquid/
    );
    expect(fails(tube('level: 0.5')).message).toMatch(/level: only means something with liquid/);
    expect(fails(tube('amount: 1')).message).toMatch(/amount: only means something with solid/);
    expect(fails(tube('fumes: 1')).message).toMatch(/fumes: only means something with vapour/);
    expect(fails(tube('ringed')).message).toMatch(/ringed: only means something with ring/);
    expect(fails(tube('ring: brown')).message).toMatch(/ring: only means something with a liquid/);
    expect(fails(tube('strip: white, stripTurn: black')).message).toMatch(/needs stripMix/);
    expect(fails(tube('bubbles')).message).toMatch(/bubbles: only means something with liquid/);
  });

  it('takes plain text or one formula as a label, not a mix', () => {
    expect(fails(tube('label: "add $x$ here"')).message).toMatch(
      /plain text or one \$\.\.\.\$ formula/
    );
    expect(() => compile(tube('label: "$\\mathrm{HCl}$"'))).not.toThrow();
    expect(() => compile(tube('label: "حمض"'))).not.toThrow();
  });

  it('refuses a prop it does not know, an empty tube size and a position it cannot read', () => {
    expect(fails(tube('colour: blue')).message).toMatch(/colour/);
    expect(fails(tube('size: 0')).message).toMatch(/size: must be above zero/);
    expect(fails(scene('tube a = 3')).message).toMatch(/\(x, y\)/);
  });

  it('refuses a tube inside repeat, where it would be built once per copy', () => {
    const src = scene(
      'param n = 2 { range: [1, 3], step: 1 }\n  repeat i in range(0, n) {\n    tube a = (i, 0)\n  }'
    );
    expect(() => compile(src)).toThrow();
  });

  it('refuses a name another tube already took', () => {
    expect(fails(scene('tube a = (0, 0)\n  tube a = (3, 0)')).message).toMatch(/already used/);
  });
});

describe('pointing at a tube', () => {
  it('lets a step indicate the whole tube or a part of it', () => {
    const out = ir(
      `${EVERYTHING}\n  step "the tube" { indicate: a }\n  step "the precipitate" { focus: a_solid }\n  step "the strip" { surround: b_strip }`
    );
    expect(out.timeline).toHaveLength(3);
  });

  it('says so when a tube has no such part', () => {
    const e = fails(scene('tube a = (0, 0) { liquid: blue }\n  step "x" { indicate: a_solid }'));
    expect(e.message).toMatch(/no object "a_solid"/);
  });

  const lesson = (target: string) =>
    lessonSchema.parse(
      compileLesson(`lesson "L" {
  slide "s" {
    id: "s"
    scene plane {
      x: [-6, 6]
      y: [-2, 6]
      aspect: equal
      axes: false
      tube ta = (-3, 0) { liquid: colourless, solid: paleyellow, settled: true }
      tube tb = (0, 0) { liquid: colourless, solid: yellow, settled: true }
      tube tc = (3, 0) { liquid: colourless, solid: white, settled: true }
    }
    hotspot {
      ask "Tap the iodide."
      target ${target}
    }
  }
}`)
    ).slides[0];
  const reg = exercises.hotspot as any;

  it('takes a tube as the place to tap', () => {
    const slide = lesson('part tb');
    expect(slide.exercise).toMatchObject({ kind: 'hotspot', target: { kind: 'rect' } });
    const t = (slide.exercise as any).target;
    expect(reg.check(slide, [0, 2])).toBe(true);
    expect(reg.check(slide, [-3, 2])).toBe(false);
    expect(reg.check(slide, [3, 2])).toBe(false);
    expect(reg.check(slide, [t.x + t.w / 2, t.y + t.h / 2])).toBe(true);
    expect(reg.check(slide, reg.solution(slide))).toBe(true);
  });

  it('takes the precipitate of a tube as the place to tap', () => {
    const slide = lesson('part tb_solid');
    const t = (slide.exercise as any).target;
    expect(t.h).toBeLessThan(1.2);
    expect(t.y).toBeLessThan(0.5);
  });
});

describe('drawing a tube', () => {
  it('draws a rack with every prop on', () => {
    const out = ir(EVERYTHING);
    const page = html(out);
    for (const id of [
      'a_glass_obj',
      'a_liquid_obj',
      'a_solid_obj',
      'a_ring_obj',
      'a_vapour_obj',
      'a_flame_obj',
      'b_strip_obj',
      'c_delivery_obj',
      'd_dropper_obj',
      'a_hit',
    ])
      expect(page, id).toContain(`data-obj="${id}"`);
    expect(page).toContain('var(--obs-yellow)');
    expect(page).toContain('var(--obs-green)');
    expect(page).toContain('var(--obs-white)');
    expect(page).toContain('var(--obs-reddishbrown)');
    expect(page).toContain('var(--obs-brown)');
    expect(page).toContain('var(--obs-black)');
    expect(page).toContain('tube-bubble');
    expect(page).toContain('tube-drop');
    expect(page).toContain('data-group="a a_liquid"');
  });

  it('draws a rack with every prop off, leaving just the glass and nothing moving', () => {
    const off = `
  bool no = false
  param zero = 0 { range: [0, 1] }
  tube a = (-3, 0) {
    liquid: yellow, level: zero, turn: green, mix: zero,
    solid: white, amount: zero, settled: no, bubbles: no,
    vapour: reddishbrown, fumes: zero, ring: brown, ringed: no,
    heat: no, strip: white, stripTurn: black, stripMix: zero
  }
  tube b = (3, 0) { liquid: blue, dropper: no }`;
    const page = html(ir(off));
    expect(page).not.toContain('tube-bubble');
    expect(page).not.toContain('tube-drop');
    expect(page).toContain('data-obj="a_glass_obj"');
    expect(page).toContain('data-obj="b_dropper_obj"');
  });

  it('draws a bare tube and one with nothing in it', () => {
    const page = html(ir('tube a = (0, 0)\n  tube b = (3, 0) { size: 2 }'));
    expect(page).toContain('data-obj="a_glass_obj"');
    expect(page).toContain('data-obj="b_glass_obj"');
    expect(page).not.toContain('--obs-');
  });

  it('survives a level the scene pushes out of range', () => {
    const page = html(
      ir(
        'param k = 5 { range: [0, 9] }\n  tube a = (0, 0) { liquid: blue, level: k, solid: white, amount: k }'
      )
    );
    expect(page).toContain('data-obj="a_liquid_obj"');
    expect(page).not.toContain('NaN');
  });
});

describe('the docs', () => {
  it('compile their example', () => {
    const spec = SPEC.find((s) => s.keyword === 'tube')!;
    expect(spec.example).toBeTruthy();
    expect(() => compile(spec.example!)).not.toThrow();
  });
});
