import { describe, it, expect } from 'vitest';
import { compile, CompileError } from '@/engine/lang';
import { evalNum, evalBool } from '@/engine/expr';
import { expandObjects } from '@/engine/runtime/expand';

type Obj = Record<string, any>;

const plane = (body: string) =>
  `scene plane {\n  x: [-6, 6]\n  y: [-6, 6]\n  param a = 0 { range: [0, 180] }\n  param d = 0 { range: [0, 9] }\n  bool on = true\n  bool other = true\n${body}\n}`;
const BODY_LINE = 8;

const space3 = (body: string) =>
  `scene space3 {\n  x: [-6, 6]\n  y: [-6, 6]\n  z: [-6, 6]\n${body}\n}`;

const objects = (src: string): Obj[] => compile(src).objects as Obj[];
const one = (body: string): Obj => objects(plane(body))[0];
const num = (e: unknown, scope: Record<string, number | boolean> = {}) =>
  evalNum(e as never, scope);
const at = (o: Obj, keys: string[], scope: Record<string, number | boolean> = {}) =>
  keys.map((k) => num(o[k], scope));

const close = (got: number[], want: number[]) =>
  want.forEach((w, i) => expect(got[i]).toBeCloseTo(w, 9));

describe('group: moving', () => {
  it('translates with at', () => {
    const p = one('  group g { point p = (1, 2) } { at: (3, 4) }');
    expect([p.x, p.y]).toEqual([4, 6]);
    expect(p.group).toEqual(['g']);
  });

  it('leaves a group with no props as a named bundle', () => {
    const p = one('  group g {\n    point p = (1, 2)\n  }');
    expect([p.x, p.y]).toEqual([1, 2]);
    expect(p.group).toEqual(['g']);
  });

  it('rotates 90 degrees about the origin, exactly', () => {
    const p = one('  group g { point p = (1, 0) } { rotate: 90 }');
    expect([p.x, p.y]).toEqual([0, 1]);
  });

  it('rotates about a non-zero origin', () => {
    const p = one('  group g { point p = (2, 1) } { rotate: 90, origin: (1, 1) }');
    expect([p.x, p.y]).toEqual([1, 2]);
    const q = one('  group g { point p = (2, 1) } { rotate: 90, origin: (1, 1), at: (10, 0) }');
    expect([q.x, q.y]).toEqual([11, 2]);
  });

  it('scales about the origin', () => {
    const p = one('  group g { point p = (3, 1) } { scale: 2, origin: (1, 1) }');
    expect([p.x, p.y]).toEqual([5, 1]);
  });

  it('an origin alone moves nothing', () => {
    const p = one('  group g { point p = (3, 1) } { origin: (1, 1) }');
    expect([p.x, p.y]).toEqual([3, 1]);
  });

  it('turns, scales and moves in that order', () => {
    const p = one('  group g { point p = (1, 0) } { rotate: 90, scale: 3, at: (1, 1) }');
    expect([p.x, p.y]).toEqual([1, 4]);
  });

  it('follows a param, evaluated at two values', () => {
    const p = one('  group g { point p = (2, 0) } { rotate: a, at: (d, 1) }');
    close(at(p, ['x', 'y'], { a: 0, d: 1 }), [3, 1]);
    close(at(p, ['x', 'y'], { a: 90, d: 4 }), [4, 3]);
    close(at(p, ['x', 'y'], { a: 180, d: 0 }), [-2, 1]);
  });

  it('emits no trig when nothing turns, and no multiply when nothing scales', () => {
    const p = one('  group g { point p = (d, 0) } { at: (2, 0) }');
    expect(JSON.stringify(p.x)).not.toMatch(/cos|sin|\*/);
    const s = one('  group g { point p = (d, 0) } { scale: 2 }');
    expect(JSON.stringify(s.x)).not.toMatch(/cos|sin/);
    const r = one('  group g { point p = (d, 0) } { rotate: a }');
    expect(JSON.stringify(r.x)).toMatch(/cos/);
    expect(JSON.stringify(r.x)).not.toMatch(/sin/);
  });

  it('folds a constant transform into plain numbers', () => {
    const o = objects(
      plane(
        '  group g {\n    point p = (1, 2)\n    line l = (0, 0) -> (1, 1)\n    polygon t = [(0, 0), (1, 0), (0, 1)]\n    curve c = (cos(t), sin(t)) { t: [0, 6] }\n  } { at: (1, 1), rotate: 30, scale: 2 }'
      )
    );
    const numbers = [o[0].x, o[0].y, o[1].x1, o[1].y2, ...o[2].points.flat()];
    for (const n of numbers) expect(typeof n).toBe('number');
    expect(o[0].x).toBeCloseTo(1 + 2 * (Math.cos(Math.PI / 6) - 2 * Math.sin(Math.PI / 6)), 9);
  });
});

describe('group: nesting', () => {
  it('applies the inner group first, then the outer', () => {
    const p = one(
      '  group outer {\n    group inner { point p = (0, 0) } { at: (1, 0) }\n  } { scale: 2 }'
    );
    expect([p.x, p.y]).toEqual([2, 0]);
    expect(p.group).toEqual(['outer', 'inner']);
    const q = one(
      '  group outer {\n    group inner { point p = (1, 0) } { rotate: 90 }\n  } { at: (5, 0) }'
    );
    expect([q.x, q.y]).toEqual([5, 1]);
  });

  it('tags every child of every level, outermost first', () => {
    const o = objects(
      plane(
        '  group outer {\n    point a = (0, 0)\n    group inner {\n      point b = (1, 1)\n    }\n  }'
      )
    );
    expect(o.map((x) => [x.id, x.group])).toEqual([
      ['a', ['outer']],
      ['b', ['outer', 'inner']],
    ]);
  });

  it('holds a repeat, rewriting its body', () => {
    const [rep] = objects(
      plane(
        '  group g {\n    repeat i in range(0, 3) {\n      point p = (i, 0)\n    }\n  } { at: (10, 1) }'
      )
    );
    expect(rep.type).toBe('repeat');
    expect(rep.body[0].group).toEqual(['g']);
    expect(at(rep.body[0], ['x', 'y'], { i: 2 })).toEqual([12, 1]);
  });

  it('sits inside a repeat and reads its variable', () => {
    const [rep] = objects(
      plane('  repeat i in range(0, 3) {\n    group g { point p = (1, 0) } { at: (i*2, 0) }\n  }')
    );
    expect(at(rep.body[0], ['x', 'y'], { i: 2 })).toEqual([5, 0]);
    const out = expandObjects([rep] as never, {}) as unknown as Obj[];
    expect(out.map((o) => num(o.x))).toEqual([1, 3, 5]);
    expect(out.every((o) => o.group?.[0] === 'g')).toBe(true);
  });

  it('carries the repeat variable through a callout, an angle and a 3D point', () => {
    const [rep] = objects(
      plane(
        '  repeat i in range(0, 2) {\n    group g {\n      callout c at (1, 1) = "hi" { to: (0, 0) }\n      angle q = [(1, 0), (0, 0), (0, 1)]\n    } { at: (i, 0) }\n  }'
      )
    );
    const out = expandObjects([rep] as never, {}) as unknown as Obj[];
    expect(num(out[2].tx)).toBe(1);
    expect(num(out[3].ax)).toBe(2);
    expect(num(out[3].x)).toBe(1);
  });
});

describe('group: each kind', () => {
  it('moves a label, a line and a vector, leaving sizes alone', () => {
    const o = objects(
      plane(
        '  group g {\n    label t at (1, 0) = "hi" { size: 20 }\n    line l = (0, 0) -> (1, 2)\n    vector v = (1, 1) -> (2, 2)\n    point p = (0, 0) { r: 9 }\n  } { at: (1, 1), scale: 2 }'
      )
    );
    expect([o[0].x, o[0].y, o[0].fontSize]).toEqual([3, 1, 20]);
    expect([o[1].x1, o[1].y1, o[1].x2, o[1].y2]).toEqual([1, 1, 3, 5]);
    expect([o[2].x1, o[2].y1, o[2].x2, o[2].y2]).toEqual([3, 3, 5, 5]);
    expect(o[3].r).toBe(9);
  });

  it('rewrites a polygon and keeps its own rotate', () => {
    const [p] = objects(
      plane(
        '  group g { polygon t = [(0, 0), (2, 0), (0, 2)] { rotate: 15 } } { at: (1, 0), rotate: 90 }'
      )
    );
    close(p.points.flat(), [1, 0, 1, 2, -1, 0]);
    expect(p.rotate).toBe(15);
  });

  it('adds the rotation to a rect and scales its size, keeping it a rect', () => {
    const [r, s] = objects(
      plane(
        '  group g {\n    rect r = (1, 1) { w: 2, h: 3, rotate: 10 }\n    rect s = (1, 0) { w: 1, h: 1 }\n  } { rotate: 20, scale: 2, at: (1, 0) }'
      )
    );
    expect(r.type).toBe('rect');
    expect([r.w, r.h, r.rotate]).toEqual([4, 6, 30]);
    const c = Math.cos(Math.PI / 9);
    const sn = Math.sin(Math.PI / 9);
    close([r.x, r.y], [1 + 2 * (c - sn), 2 * (sn + c)]);
    expect(s.rotate).toBe(20);
  });

  it('scales a circle and turns an arc', () => {
    const [c, a] = objects(
      plane(
        '  group g {\n    circle c = (1, 0) { r: 2 }\n    arc a = (0, 0) { r: 1, from: 10, to: 80 }\n  } { rotate: 90, scale: 3, at: (0, 1) }'
      )
    );
    expect([c.x, c.y, c.r]).toEqual([0, 4, 6]);
    expect([a.r, a.start, a.end]).toEqual([3, 100, 170]);
  });

  it('turns y = f(x) into a parametric curve over the x domain', () => {
    const [c] = objects(plane('  group g { curve f = x^2 { color: primary } } { at: (1, 2) }'));
    expect(c.expr).toBeUndefined();
    expect(c.tDomain).toEqual([-6, 6]);
    expect(at(c, ['xExpr', 'yExpr'], { t: 3 })).toEqual([4, 11]);
    const [r] = objects(plane('  group g { curve f = x^2 } { rotate: 90 }'));
    close(at(r, ['xExpr', 'yExpr'], { t: 2 }), [-4, 2]);
  });

  it('rewrites a parametric curve as a point', () => {
    const [c] = objects(
      plane('  group g { curve c = (cos(t), sin(t)) { t: [0, 6], steps: 50 } } { scale: 2 }')
    );
    expect(at(c, ['xExpr', 'yExpr'], { t: 0 })).toEqual([2, 0]);
    expect(c.tSteps).toBe(50);
  });

  it('leaves a curve that reads a state param alone in the expression', () => {
    const [c] = objects(plane('  group g { curve f = a*x } { at: (0, 1) }'));
    expect(at(c, ['xExpr', 'yExpr'], { t: 2, a: 3 })).toEqual([2, 7]);
  });

  it('moves and scales an image and keeps its pixel-free fields', () => {
    const [i] = objects(
      plane(
        '  group g { image im = (1, 1) { w: 2, h: 1, src: "/x.png", alt: "pic" } } { at: (1, 0), scale: 2 }'
      )
    );
    expect([i.x, i.y, i.w, i.h]).toEqual([3, 2, 4, 2]);
  });

  it('rewrites the ends of a brace and a dimension, a callout and an angle', () => {
    const o = objects(
      plane(
        '  group g {\n    brace b = (0, 0) -> (2, 0) { label: "x" }\n    dimension m = (0, 1) -> (2, 1) { label: "y", offset: 12 }\n    callout c at (1, 1) = "here" { to: (0, 0), size: 14 }\n    angle q = [(1, 0), (0, 0), (0, 1)] { r: 20 }\n  } { rotate: 90, at: (1, 0) }'
      )
    );
    close([o[0].x1, o[0].y1, o[0].x2, o[0].y2], [1, 0, 1, 2]);
    expect(o[1].offset).toBe(12);
    close([o[1].x1, o[1].y1, o[1].x2, o[1].y2], [0, 0, 0, 2]);
    close([o[2].x, o[2].y, o[2].tx, o[2].ty], [0, 1, 1, 0]);
    expect(o[2].fontSize).toBe(14);
    close([o[3].ax, o[3].ay, o[3].x, o[3].y, o[3].bx, o[3].by], [1, 1, 1, 0, 0, 0]);
    expect(o[3].r).toBe(20);
  });

  it('translates and scales a highlight and a slope', () => {
    const [h, s] = objects(
      plane(
        '  group g {\n    highlight h = (0, 0) -> (1, 1)\n    slope s = (0, 0) -> (1, 2)\n  } { at: (1, 0), scale: 2 }'
      )
    );
    expect([h.x1, h.y1, h.x2, h.y2]).toEqual([1, 0, 3, 2]);
    expect([s.x1, s.y1, s.x2, s.y2]).toEqual([1, 0, 3, 4]);
  });

  it('keeps an area, a draggable point and a through: line in a group that does not move', () => {
    const o = objects(
      plane(
        '  point q = (0, 0)\n  group g {\n    area ar = x^2\n    point p = (1, 1) { drag: x -> d }\n    line l { through: q, slope: 1 }\n  }'
      )
    );
    expect(o.map((x) => x.group)).toEqual([undefined, ['g'], ['g'], ['g']]);
  });
});

describe('group: space3', () => {
  it('turns about x, then y, then z', () => {
    const p = objects(space3('  group g { point3 p = (1, 0, 0) } { rotate: (0, 0, 90) }'))[0];
    expect([p.x, p.y, p.z]).toEqual([0, 1, 0]);
    const q = objects(space3('  group g { point3 p = (0, 1, 0) } { rotate: (90, 0, 90) }'))[0];
    expect([q.x, q.y, q.z]).toEqual([0, 0, 1]);
    const r = objects(space3('  group g { point3 p = (1, 0, 0) } { rotate: (0, 90, 90) }'))[0];
    expect([r.x, r.y, r.z]).toEqual([0, 0, -1]);
  });

  it('moves, scales and turns about a 3D origin', () => {
    const p = objects(
      space3(
        '  group g { point3 p = (2, 1, 1) } { origin: (1, 1, 1), scale: 2, rotate: (0, 0, 90), at: (0, 0, 5) }'
      )
    )[0];
    expect([p.x, p.y, p.z]).toEqual([1, 3, 6]);
  });

  it('rewrites a segment, a polygon and a label as points', () => {
    const o = objects(
      space3(
        '  group g {\n    segment3 s = (0, 0, 0) -> (1, 0, 0) { arrow }\n    polygon3 f = [(0, 0, 0), (1, 0, 0), (0, 1, 0)]\n    label3 t at (1, 1, 1) = "t"\n  } { at: (1, 2, 3), rotate: (0, 0, 90) }'
      )
    );
    expect([o[0].x1, o[0].y1, o[0].z1, o[0].x2, o[0].y2, o[0].z2]).toEqual([1, 2, 3, 1, 3, 3]);
    expect(o[1].points).toEqual([
      [1, 2, 3],
      [1, 3, 3],
      [0, 2, 3],
    ]);
    expect([o[2].x, o[2].y, o[2].z]).toEqual([0, 3, 4]);
  });

  it('turns a plane normal but never moves or scales it', () => {
    const [p] = objects(
      space3(
        '  group g { plane3 pl { normal: (0, 0, 1), through: (0, 0, 0), size: 2 } } { rotate: (90, 0, 0), at: (1, 2, 3), scale: 2 }'
      )
    );
    expect([p.nx, p.ny, p.nz]).toEqual([0, -1, 0]);
    expect(p.through).toEqual([1, 2, 3]);
    expect(p.size).toBe(4);
  });

  it('rewrites every point of an arc3 and scales its radius', () => {
    const [a] = objects(
      space3(
        '  group g { arc3 q = [(1, 0, 0), (0, 0, 0), (0, 1, 0)] { r: 1 } } { at: (0, 0, 1), scale: 2 }'
      )
    );
    expect([a.ax, a.ay, a.az, a.x, a.y, a.z, a.bx, a.by, a.bz]).toEqual([
      2, 0, 1, 0, 0, 1, 0, 2, 1,
    ]);
    expect(a.r).toBe(2);
  });
});

describe('group: pushed down to every child', () => {
  it('multiplies alpha into a child that has its own', () => {
    const o = objects(
      plane(
        '  group g {\n    point a = (0, 0)\n    point b = (1, 0) { alpha: 0.5 }\n    point c = (2, 0) { alpha: d }\n  } { alpha: 0.5 }'
      )
    );
    expect(o[0].alpha).toBe(0.5);
    expect(o[1].alpha).toBe(0.25);
    expect(num(o[2].alpha, { d: 0.5 })).toBe(0.25);
  });

  it('ands show into a child that has its own', () => {
    const o = objects(
      plane(
        '  group g {\n    point a = (0, 0)\n    point b = (1, 0) { show: other }\n  } { show: on }'
      )
    );
    expect(evalBool(o[0].visibleIf, { on: true })).toBe(true);
    expect(evalBool(o[0].visibleIf, { on: false })).toBe(false);
    expect(evalBool(o[1].visibleIf, { on: true, other: true })).toBe(true);
    expect(evalBool(o[1].visibleIf, { on: true, other: false })).toBe(false);
    expect(evalBool(o[1].visibleIf, { on: false, other: true })).toBe(false);
  });

  it('makes every child context, keeping one that already is', () => {
    const o = objects(
      plane('  group g {\n    point a = (0, 0)\n    point b = (1, 0) { context }\n  } { context }')
    );
    expect(o.map((x) => x.context)).toEqual([true, true]);
    const p = one('  group g { point a = (0, 0) }');
    expect(p.context).toBeUndefined();
  });

  it('reaches the body of a repeat', () => {
    const [rep] = objects(
      plane('  group g {\n    repeat i in range(0, 2) { point p = (i, 0) }\n  } { alpha: 0.5 }')
    );
    expect(rep.body[0].alpha).toBe(0.5);
  });

  it('composes through nested groups', () => {
    const p = one(
      '  group outer {\n    group inner { point p = (0, 0) } { alpha: 0.5 }\n  } { alpha: 0.5 }'
    );
    expect(p.alpha).toBe(0.25);
  });
});

describe('group: ids', () => {
  it('refuses two groups with one id', () => {
    expect(() =>
      compile(plane('  group g { point p = (0, 0) }\n  group g { point q = (1, 0) }'))
    ).toThrow(/"g" is already used by another object or group/);
  });

  it('refuses a group id an object already has, before or after', () => {
    expect(() => compile(plane('  point g = (0, 0)\n  group g { point q = (1, 0) }'))).toThrow(
      /"g" is already used by another object or group/
    );
    expect(() => compile(plane('  group g { point q = (1, 0) }\n  point g = (0, 0)'))).toThrow(
      /"g" is already used by another object or group/
    );
  });

  it('refuses a group id used again inside itself', () => {
    expect(() => compile(plane('  group g { group g { point q = (1, 0) } }'))).toThrow(
      /"g" is already used by another object or group/
    );
  });

  it('allows a group made with an f-string id in a loop', () => {
    const o = objects(
      plane('  for i in range(0, 2) {\n    group f"g{i}" { point f"p{i}" = (i, 0) }\n  }')
    );
    expect(o.map((x) => x.group)).toEqual([['g0'], ['g1']]);
  });
});

describe('group: attention and morph', () => {
  const scene = (steps: string) =>
    plane(
      `  param m = 0 { range: [0, 1] }\n  group g {\n    point pa = (0, 0)\n    point pb = (1, 0)\n  } { at: (d, 0) }\n  point solo = (3, 3)\n  group h { point c = (2, 2) }\n${steps}`
    );

  it('takes a group id in indicate, focus and surround', () => {
    const ir = compile(
      scene(
        '  step "one" { indicate: g }\n  step "two" { focus: [g, solo] }\n  step "three" { surround: h }'
      )
    );
    expect(ir.timeline!.map((s) => [s.indicate, s.focus, s.surround])).toEqual([
      [['g'], undefined, undefined],
      [undefined, ['g', 'solo'], undefined],
      [undefined, undefined, ['h']],
    ]);
  });

  it('refuses a group id that is not in the scene, suggesting one', () => {
    expect(() => compile(scene('  step "x" { indicate: gg }'))).toThrow(
      /indicate: no object "gg".*did you mean "g"\?/
    );
  });

  it('crossfades a group into an object without moving anything', () => {
    const o = objects(scene('  morph g -> solo { by: m }'));
    const [a, b, solo] = o;
    expect(num(a.alpha, { m: 0.25 })).toBeCloseTo(0.75, 9);
    expect(num(b.alpha, { m: 0.25 })).toBeCloseTo(0.75, 9);
    expect(num(solo.alpha, { m: 0.25 })).toBeCloseTo(0.25, 9);
    expect(num(solo.x)).toBe(3);
    expect(num(a.x, { d: 0 })).toBe(0);
  });

  it('crossfades an object into a group, and a group into a group', () => {
    const o = objects(scene('  morph solo -> g { by: m }\n  morph g -> h { by: m }'));
    const byId = Object.fromEntries(o.map((x) => [x.id, x]));
    const m = { m: 0.25 };
    expect(num(byId.solo.alpha, m)).toBeCloseTo(0.75, 9);
    expect(num(byId.pa.alpha, m)).toBeCloseTo(0.25 * 0.75, 9);
    expect(num(byId.c.alpha, m)).toBeCloseTo(0.25, 9);
    expect(num(byId.solo.x)).toBe(3);
  });

  it('still moves an object into an object', () => {
    const o = objects(
      plane(
        '  param m = 0 { range: [0, 1] }\n  point a = (0, 0)\n  point b = (4, 0)\n  morph a -> b { by: m }'
      )
    );
    expect(num(o[0].x, { m: 0.5 })).toBe(2);
  });

  it('refuses a morph that names nothing', () => {
    expect(() => compile(scene('  morph g -> nope { by: m }'))).toThrow(/morph: no object "nope"/);
  });
});

describe('group: refusals', () => {
  const MOVES = '{ at: (1, 0) }';
  const cases: [string, string, string, number][] = [
    [
      'a draggable point',
      `  group g {\n    point p = (0, 0) { drag: x -> d }\n  } ${MOVES}`,
      "drag: inside a group that moves isn't supported yet",
      2,
    ],
    [
      'a line by through:',
      `  point q = (0, 0)\n  group g {\n    line l { through: q, slope: 1 }\n  } ${MOVES}`,
      "a line given by through: and slope: can't sit in a group that moves",
      3,
    ],
    [
      'a curve with where:',
      `  group g {\n    curve f = x { where: x > 0 }\n  } ${MOVES}`,
      "where: on a curve can't sit in a group that moves",
      2,
    ],
    [
      'a curve that reads t',
      `  param t = 1 { range: [0, 2] }\n  group g {\n    curve f = t*x\n  } ${MOVES}`,
      "a curve in a group that moves is drawn over t, so it can't read a param called t",
      3,
    ],
    [
      'an area',
      `  group g {\n    area ar = x^2\n  } ${MOVES}`,
      "area can't sit in a group that moves",
      2,
    ],
    [
      'a gas',
      `  group g {\n    gas gs = (-4, -1) -> (4, 1)\n  } ${MOVES}`,
      "gas can't sit in a group that moves",
      2,
    ],
    [
      'a rotated image',
      `  group g {\n    image im = (0, 0) { w: 1, h: 1, src: "/x.png", alt: "pic" }\n  } { rotate: 10 }`,
      "an image stays level, so it can't sit in a group that rotates",
      2,
    ],
    [
      'a rotated highlight',
      `  group g {\n    highlight h = (0, 0) -> (1, 1)\n  } { rotate: 10 }`,
      "a highlight stays level, so it can't sit in a group that rotates",
      2,
    ],
    [
      'a rotated slope',
      `  group g {\n    slope s = (0, 0) -> (1, 1)\n  } { rotate: 10 }`,
      "a slope's triangle stays level, so it can't sit in a group that rotates",
      2,
    ],
    [
      'a three-angle rotate on a flat scene',
      `  group g { point p = (0, 0) } { rotate: (1, 2, 3) }`,
      'rotate in a flat group takes one angle in degrees',
      1,
    ],
    [
      'a pair for at in a flat scene',
      `  group g { point p = (0, 0) } { at: (1, 2, 3) }`,
      'group at: takes (x, y) in a flat scene',
      1,
    ],
    [
      'a param inside',
      `  group g {\n    param k = 1 { range: [0, 2] }\n    point p = (k, 0)\n  }`,
      'a group holds objects; declare param outside it',
      2,
    ],
    [
      'a slider inside',
      `  group g {\n    point p = (0, 0)\n    slider d\n  }`,
      'a group holds objects; declare slider outside it',
      3,
    ],
    [
      'a step inside',
      `  group g {\n    point p = (0, 0)\n    step "hi" { set: { d: 1 } }\n  }`,
      'a group holds objects; declare step outside it',
      3,
    ],
    [
      'a morph inside',
      `  point u = (0, 0)\n  point v = (1, 0)\n  group g {\n    point p = (0, 0)\n    morph u -> v { by: d }\n  }`,
      'a group holds objects; declare morph outside it',
      5,
    ],
    [
      'a param inside a loop inside',
      `  group g {\n    for i in range(0, 2) {\n      bool flag = true\n    }\n  }`,
      'a group holds objects; declare bool outside it',
      3,
    ],
    ['an empty group', `  group g {\n  }`, 'group body has no objects', 1],
  ];

  for (const [name, body, message, line] of cases) {
    it(`refuses ${name}`, () => {
      try {
        compile(plane(body));
        expect.unreachable('compiled');
      } catch (e) {
        expect(e).toBeInstanceOf(CompileError);
        expect((e as CompileError).raw).toContain(message);
        expect((e as CompileError).line).toBe(BODY_LINE - 1 + line);
      }
    });
  }

  it('refuses a param declared by a macro the group calls', () => {
    expect(() =>
      compile(
        plane('  def mk() {\n    param k = 1 { range: [0, 2] }\n  }\n  group g {\n    mk()\n  }')
      )
    ).toThrow(/a group holds objects; declare a param outside it/);
  });

  it('refuses a fixed label3 and a bare rotate in a space3 group that moves', () => {
    expect(() =>
      compile(space3('  group g { label3 t at (0.5, 0.5) = "t" { fixed } } { at: (1, 0, 0) }'))
    ).toThrow(/a fixed label3 sits in the frame/);
    expect(() => compile(space3('  group g { point3 p = (0, 0, 0) } { rotate: 30 }'))).toThrow(
      /rotate in a space3 group takes \(rx, ry, rz\)/
    );
    expect(() => compile(space3('  group g { point3 p = (0, 0, 0) } { at: (1, 2) }'))).toThrow(
      /group at: takes \(x, y, z\) in a space3 scene/
    );
    expect(() =>
      compile(
        space3(
          '  param a = 0 { range: [0, 1] }\n  group g { point3 p = (0, 0, 0) { drag: x -> a } } { at: (1, 0, 0) }'
        )
      )
    ).toThrow(/drag: inside a group that moves isn't supported yet/);
  });

  it('refuses a plane3 in a group whose scale is live', () => {
    expect(() =>
      compile(
        space3(
          '  param k = 1 { range: [1, 2] }\n  group g { plane3 pl { normal: (0, 0, 1), through: (0, 0, 0) } } { scale: k }'
        )
      )
    ).toThrow(/a plane3 keeps one size, so its group's scale can't read a param/);
  });

  it('refuses a group on a numberline and in a circuit', () => {
    expect(() =>
      compile('scene numberline {\n  x: [0, 5]\n  group g { point p = (1, 0) }\n}')
    ).toThrow(/group needs a plane or a space3 scene, not a numberline/);
    expect(() =>
      compile(
        'scene circuit {\n  x: [-1, 7]\n  y: [-1, 5]\n  group g { point p = (1, 0) }\n  resistor R = (3, 4) -> (6, 4) { ohm: 3 }\n}'
      )
    ).toThrow(/group needs a plane or a space3 scene, not a circuit/);
  });

  it('refuses a prop the group does not have', () => {
    expect(() => compile(plane('  group g { point p = (0, 0) } { tilt: 3 }'))).toThrow(
      /group has no "tilt" property/
    );
  });

  it('does not refuse a refused kind in a group that does not move', () => {
    expect(() => compile(plane('  group g { area ar = x^2 } { alpha: 0.5 }'))).not.toThrow();
  });
});
