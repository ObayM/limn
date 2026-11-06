import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, it, expect } from 'vitest';
import { compile, compileLesson, CompileError } from '@/engine/lang';
import { Scene } from '@/engine';
import { evalText, evalExpr } from '@/engine/expr';
import { withDefs } from '@/engine/runtime/defs';
import { evalGoals } from '@/engine/runtime/goals';
import { configText, moment, parseSpecies, unpaired } from '@/engine/chem/orbitals';

const scene = (body: string) =>
  `scene plane {\n  x: [-6, 6]\n  y: [-4, 4]\n  aspect: equal\n  ${body}\n}`;
const ir = (body: string) => compile(scene(body)) as any;
const labels = (out: any) => out.objects.filter((o: any) => o.type === 'label');
const shown = (out: any, id: string, scope: Record<string, number>) =>
  evalText(out.objects.find((o: any) => o.id === id).text, withDefs(out.defs, scope));
const fails = (src: string) => {
  try {
    compileLesson(src);
  } catch (e) {
    return e as CompileError;
  }
  throw new Error('compiled');
};

const LOST = 'param lost = 0 { range: [0, 7], step: 1 }';
const FILL = 'param n = 0 { range: [0, 8], step: 1 }';

describe('subshell labels follow fill and remove', () => {
  it('count live as the param moves', () => {
    const out = ir(`${FILL}\n  orbitals fe = "Fe" { fill: n }`);
    const at = (n: number) => [shown(out, 'fe_4s_lbl', { n }), shown(out, 'fe_3d_lbl', { n })];
    expect(at(0)).toEqual(['\\mathrm{4s^{0}}', '\\mathrm{3d^{0}}']);
    expect(at(5)).toEqual(['\\mathrm{4s^{2}}', '\\mathrm{3d^{3}}']);
    expect(at(8)).toEqual(['\\mathrm{4s^{2}}', '\\mathrm{3d^{6}}']);
  });

  it('count leaving in ionization order', () => {
    const out = ir(`${LOST}\n  orbitals fe = "Fe" { remove: lost }`);
    expect(shown(out, 'fe_4s_lbl', { lost: 1 })).toBe('\\mathrm{4s^{1}}');
    expect(shown(out, 'fe_3d_lbl', { lost: 3 })).toBe('\\mathrm{3d^{5}}');
  });

  it('fold to the count when fill and remove are plain numbers', () => {
    const out = ir('orbitals fe = "Fe" { fill: 3 }');
    expect(labels(out).map((o: any) => o.text)).toEqual([
      '\\mathrm{4s^{2}}',
      '\\mathrm{3d^{1}}',
      '\\mathrm{[Ar]}',
    ]);
  });
});

describe('readings follow fill and remove', () => {
  const read = (props: string, scope: Record<string, number>) => {
    const out = ir(
      `${LOST}\n  orbitals fe = "Fe" { ${props} }\n  label l1 at (0, 0) = "{unpaired(fe)}"\n  label l2 at (0, 1) = "{moment(fe)}"\n  label l3 at (0, 2) = "{config(fe)}"\n  label l4 at (0, 3) = "{config(fe)}" { tex }`
    );
    return ['l1', 'l2', 'l3', 'l4'].map((id) => shown(out, id, scope));
  };

  it.each([
    [0, 'Fe'],
    [1, 'Fe+'],
    [2, 'Fe2+'],
    [3, 'Fe3+'],
  ])('with %i removed it reads like %s', (lost, species) => {
    const sp = parseSpecies(species);
    expect(read('remove: lost', { lost })).toEqual([
      String(unpaired(sp)),
      moment(sp),
      configText(sp, false),
      configText(sp, true),
    ]);
  });

  it('drops a subshell that reaches zero, so Mn7+ is the core alone', () => {
    const out = ir(
      `${LOST}\n  orbitals mn = "Mn" { remove: lost }\n  label l at (0, 0) = "{config(mn)}"\n  label t at (0, 1) = "{config(mn)}" { tex }`
    );
    expect(shown(out, 'l', { lost: 7 })).toBe(configText(parseSpecies('Mn7+'), false));
    expect(shown(out, 'l', { lost: 7 })).toBe('[Ar]');
    expect(shown(out, 't', { lost: 7 })).toBe('\\mathrm{[Ar]}');
    expect(shown(out, 'l', { lost: 2 })).toBe(configText(parseSpecies('Mn2+'), false));
  });

  it('builds up with fill, with no stray separator when there is no core', () => {
    const out = ir(
      `${FILL}\n  orbitals he = "He" { fill: n }\n  label l at (0, 0) = "{config(he)}"\n  label t at (0, 1) = "{config(he)}" { tex }`
    );
    expect(shown(out, 'l', { n: 0 })).toBe('');
    expect(shown(out, 'l', { n: 1 })).toBe('1s¹');
    expect(shown(out, 'l', { n: 2 })).toBe('1s²');
    expect(shown(out, 't', { n: 2 })).toBe('\\mathrm{1s^2}');
  });

  it('builds up behind a core', () => {
    const out = ir(
      `${FILL}\n  orbitals o = "O" { fill: n }\n  label l at (0, 0) = "{config(o)}"\n  label t at (0, 1) = "{config(o)}" { tex }`
    );
    expect(shown(out, 'l', { n: 0 })).toBe('[He]');
    expect(shown(out, 'l', { n: 6 })).toBe('[He] 2s² 2p⁴');
    expect(shown(out, 't', { n: 6 })).toBe('\\mathrm{[He],\\ 2s^2,\\ 2p^4}');
  });

  it('is plain text when fill and remove are plain numbers', () => {
    const out = ir(
      'orbitals fe = "Fe" { remove: 3 }\n  label l at (0, 0) = "{unpaired(fe)} {moment(fe)} {config(fe)}"'
    );
    expect(labels(out).find((o: any) => o.id === 'l').text).toBe('5 5.92 [Ar] 3d⁵');
  });

  it('keeps reading the whole species when nothing is counted', () => {
    const out = ir('orbitals fe = "Fe"\n  label l at (0, 0) = "{unpaired(fe)} {config(fe)}"');
    expect(out.defs).toBeUndefined();
    expect(labels(out).find((o: any) => o.id === 'l').text).toBe('4 [Ar] 4s² 3d⁶');
  });
});

describe('defs', () => {
  const out = ir(`${LOST}\n  orbitals fe = "Fe" { remove: lost }`);

  it('names the counts, the unpaired electrons and the moment', () => {
    expect(Object.keys(out.defs).sort()).toEqual(
      ['moment_fe', 'n_fe_3d', 'n_fe_4s', 'unpaired_fe'].sort()
    );
    const at = (lost: number) => withDefs(out.defs, { lost });
    expect(at(3).unpaired_fe).toBe(5);
    expect(at(3).n_fe_3d).toBe(5);
    expect(at(0).n_fe_4s).toBe(2);
    expect(at(3).moment_fe).toBeCloseTo(Math.sqrt(35), 10);
    expect(evalExpr(out.defs.unpaired_fe, { lost: 2 })).toBe(4);
  });

  it('survive a trip through JSON in any key order', () => {
    const back = JSON.parse(JSON.stringify(out.defs));
    const reversed = Object.fromEntries(Object.entries(back).reverse());
    expect(withDefs(reversed as never, { lost: 3 }).moment_fe).toBeCloseTo(Math.sqrt(35), 10);
  });

  it('are not there for a static diagram', () => {
    expect(ir('orbitals fe = "Fe"').defs).toBeUndefined();
  });

  it('refuse a name that is already state', () => {
    expect(() =>
      ir(`param unpaired_fe = 0\n  ${LOST}\n  orbitals fe = "Fe" { remove: lost }`)
    ).toThrow(/unpaired_fe/);
  });
});

const slide = (extra: string) => `lesson "L" {
  slide "S" {
    id: "s"
    > Fe has \${unpaired_fe} unpaired electrons and a moment of \${fixed(moment_fe, 2)} BM.
    scene plane {
      x: [-6, 6]
      y: [-4, 4]
      aspect: equal
      ${LOST}
      orbitals fe = "Fe" { remove: lost }
      slider lost
    }
${extra}
  }
}`;

describe('prose and goals read them', () => {
  it('puts the names in slide.live and evaluates them with the scene', () => {
    const lesson = compileLesson(slide(''));
    const s: any = lesson.slides[0];
    expect(Object.keys(s.live)).toEqual(['unpaired_fe', 'fixed(moment_fe, 2)']);
    const scope = withDefs(s.scene.defs, { lost: 3 });
    expect(evalExpr(s.live.unpaired_fe, scope)).toBe(5);
  });

  it('gate a goal on an unpaired count', () => {
    const lesson = compileLesson(
      slide('    goal "Take electrons away until five are unpaired." { when: unpaired_fe == 5 }')
    );
    const s: any = lesson.slides[0];
    const met = (lost: number) => evalGoals(s.goals, [false], withDefs(s.scene.defs, { lost }))[0];
    expect(met(0)).toBe(false);
    expect(met(3)).toBe(true);
  });

  it('say so for a name nothing defines', () => {
    expect(fails(slide('').replace('unpaired_fe', 'unpaired_fx')).message).toMatch(/unpaired_fx/);
  });

  it('are read by the player with no extra work', () => {
    const out = ir(
      `${LOST}\n  orbitals fe = "Fe" { remove: lost }\n  label l at (0, 0) = "{unpaired(fe)} unpaired" { tex }`
    );
    const html = renderToStaticMarkup(
      React.createElement(Scene, { ir: out, initial: { lost: 3 } })
    );
    expect(html).toContain('5 unpaired');
  });
});
