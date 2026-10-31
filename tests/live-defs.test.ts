import { describe, it, expect } from 'vitest';
import { compile, compileLesson, CompileError } from '@/engine/lang';
import { evalNum } from '@/engine/expr';
import { expandObjects } from '@/engine/runtime/expand';

type Obj = Record<string, any>;
type Scope = Record<string, number | boolean>;

const plane = (body: string) =>
  `scene plane {\n  x: [-6, 6]\n  y: [-6, 6]\n  param t = 2 { range: [0, 9] }\n  param u = 1 { range: [0, 9] }\n${body}\n}`;
const BODY_LINE = 6;

const space3 = (body: string) =>
  `scene space3 {\n  x: [-6, 6]\n  y: [-6, 6]\n  z: [-6, 6]\n  param t = 2 { range: [0, 9] }\n${body}\n}`;

const objects = (src: string): Obj[] => compile(src).objects as Obj[];
const num = (e: unknown, scope: Scope = {}) => evalNum(e as never, scope);

const failure = (src: string): CompileError => {
  try {
    compile(src);
  } catch (e) {
    if (e instanceof CompileError) return e;
    throw e;
  }
  throw new Error('expected a CompileError');
};

const DOT = 'def m(a) {\n  point p = (a, 1)\n}\n';

describe('def: live arguments', () => {
  it('passes a param through as a tree', () => {
    const [p] = objects(plane(`${DOT}m(t)`));
    expect(p.x).toEqual({ k: 'id', name: 't' });
    expect(num(p.x, { t: 2 })).toBe(2);
    expect(num(p.x, { t: 7 })).toBe(7);
  });

  it('passes an expression that reads a param', () => {
    const [p] = objects(plane(`${DOT}m(t * 2 + 1)`));
    expect(num(p.x, { t: 2 })).toBe(5);
    expect(num(p.x, { t: 4 })).toBe(9);
  });

  it('mixes a fixed and a live argument in one call', () => {
    const [p] = objects(plane('def m(a, b) {\n  point p = (a, b)\n}\nm(t, 3)'));
    expect(p.x).toEqual({ k: 'id', name: 't' });
    expect(p.y).toBe(3);
  });

  it('keeps a fixed expression argument a number', () => {
    const [p] = objects(plane(`${DOT}m(2 * 3)`));
    expect(p.x).toBe(6);
  });

  it('does not let a loop variable in the body capture the caller name', () => {
    const [p0, p1] = objects(
      plane('def m(a) {\n  for t in range(0, 2) {\n    point f"p{t}" = (a, t)\n  }\n}\nm(t)')
    );
    expect(num(p0.x, { t: 5 })).toBe(5);
    expect(num(p1.x, { t: 5 })).toBe(5);
    expect([p0.y, p1.y]).toEqual([0, 1]);
  });

  it('does not let a let in the body capture the caller name', () => {
    const [p] = objects(plane('def m(a) {\n  let t = 100\n  point p = (a, t)\n}\nm(t + 1)'));
    expect(num(p.x, { t: 5 })).toBe(6);
    expect(p.y).toBe(100);
  });

  it('passes a live parameter on to another def', () => {
    const [p] = objects(
      plane('def inner(a) {\n  point p = (a, 0)\n}\ndef outer(b) {\n  inner(b * 2)\n}\nouter(t)')
    );
    expect(num(p.x, { t: 3 })).toBe(6);
  });

  it('works for a lesson-level def called in a slide scene', () => {
    const ir = compileLesson(
      'lesson "Live" {\n  def dot(a) {\n    point p = (a, 0)\n  }\n\n  slide "One" {\n    scene plane {\n      x: [-5, 5]\n      y: [-5, 5]\n      param t = 1 { range: [0, 4] }\n      dot(t + 1)\n    }\n  }\n}'
    );
    const p = ir.slides[0].scene!.objects[0] as Obj;
    expect(num(p.x, { t: 3 })).toBe(4);
  });

  it('works in a space3 scene', () => {
    const [p] = objects(space3('def m(a) {\n  point3 p = (a, 0, 0)\n}\nm(t * 2)'));
    expect(num(p.x, { t: 3 })).toBe(6);
  });

  it('gives each repeat instance its own coordinates', () => {
    const [rep] = objects(plane(`${DOT}repeat i in range(0, 3) {\n  m(i * 2)\n}`));
    const out = expandObjects([rep] as never, {}) as unknown as Obj[];
    expect(out.map((o) => num(o.x))).toEqual([0, 2, 4]);
  });

  it('keeps a live argument live inside a for body', () => {
    const out = objects(
      plane('def m(a, k) {\n  point f"p{k}" = (a, k)\n}\nfor k in range(0, 2) {\n  m(t, k)\n}')
    );
    expect(out.map((o) => num(o.x, { t: 4 }))).toEqual([4, 4]);
    expect(out.map((o) => o.y)).toEqual([0, 1]);
  });
});

describe('def: live text', () => {
  it('reads ${a} in a label', () => {
    const [l] = objects(plane('def m(a) {\n  label l at (0, 0) = "h = ${a}"\n}\nm(t * 2)'));
    expect(l.text.parts[0]).toBe('h = ');
    expect(num(l.text.parts[1], { t: 3 })).toBe(6);
  });

  it('reads {a} in an f-string label', () => {
    const [l] = objects(plane('def m(a) {\n  label l at (0, 0) = f"h = {a}"\n}\nm(t * 2)'));
    expect(l.text.parts[0]).toBe('h = ');
    expect(num(l.text.parts[1], { t: 3 })).toBe(6);
  });

  it('still folds a fixed {n} in the same f-string', () => {
    const [l] = objects(plane('def m(a, n) {\n  label l at (0, 0) = f"{n}: {a}"\n}\nm(t, 3)'));
    expect(l.text.parts[0]).toBe('3: ');
    expect(num(l.text.parts[1], { t: 8 })).toBe(8);
  });
});

describe('let: live values', () => {
  it('binds a tree when the value reads state', () => {
    const [p] = objects(plane('let a = t * 2\npoint p = (a, 1)'));
    expect(num(p.x, { t: 2 })).toBe(4);
    expect(num(p.x, { t: 5 })).toBe(10);
  });

  it('keeps a fixed let a number', () => {
    const [p] = objects(plane('let w = 2 * 3\npoint p = (w, 1)'));
    expect(p.x).toBe(6);
  });

  it('reads a live parameter inside a def', () => {
    const [p] = objects(plane('def m(b) {\n  let c = b + 1\n  point p = (c, 0)\n}\nm(t)'));
    expect(num(p.x, { t: 2 })).toBe(3);
  });

  it('reports a typo with its line and a suggestion', () => {
    const e = failure(plane('let a = tt * 2'));
    expect(e.line).toBe(BODY_LINE);
    expect(e.raw).toBe('"tt" is not defined here — did you mean "t"?');
  });
});

describe('live names: refusals', () => {
  const live = (body: string) => `def m(a) {\n${body}\n}\nm(t)`;

  it('refuses a live name in a for range', () => {
    const e = failure(plane(live('  for i in range(0, a) {\n    point f"p{i}" = (i, 0)\n  }')));
    expect(e.line).toBe(BODY_LINE + 1);
    expect(e.raw).toBe(
      'a for range is fixed when the lesson compiles, and "a" changes as the scene runs; use repeat for a count that follows the scene'
    );
  });

  it('refuses a live name in an if', () => {
    const e = failure(plane(live('  if a > 1 {\n    point p = (0, 0)\n  }')));
    expect(e.line).toBe(BODY_LINE + 1);
    expect(e.raw).toBe(
      'if decides when the lesson compiles, and "a" changes as the scene runs; put show: on the objects instead'
    );
  });

  it('refuses a live name in an elif', () => {
    const e = failure(
      plane(live('  if false {\n    point p = (0, 0)\n  } elif a > 1 {\n    point q = (0, 0)\n  }'))
    );
    expect(e.raw).toContain('if decides when the lesson compiles, and "a" changes');
  });

  it('refuses a live name in an f-string id', () => {
    const e = failure(plane(live('  point f"p{a}" = (a, 0)')));
    expect(e.line).toBe(BODY_LINE + 1);
    expect(e.raw).toBe(
      'an id is fixed when the lesson compiles, so it can\'t read "a", which changes as the scene runs'
    );
  });

  it('refuses an f-string id that reads a state param directly', () => {
    const e = failure(plane('point f"P{t}" = (1, 1)'));
    expect(e.line).toBe(BODY_LINE);
    expect(e.raw).toBe(
      'an id is fixed when the lesson compiles, and "t" isn\'t a compile-time value here'
    );
  });

  it('suggests the loop variable for a typo in an f-string id', () => {
    const e = failure(plane('for i in range(0, 2) {\n  point f"P{ii}" = (1, 1)\n}'));
    expect(e.line).toBe(BODY_LINE + 1);
    expect(e.raw).toBe(
      'an id is fixed when the lesson compiles, and "ii" isn\'t a compile-time value here — did you mean "i"?'
    );
  });

  it('still allows a fixed name in an f-string id', () => {
    const out = objects(plane('for i in range(0, 2) {\n  point f"P{i}" = (i, 1)\n}'));
    expect(out.map((o) => o.id)).toEqual(['P0', 'P1']);
  });

  it('refuses a live name where a number is fixed at compile time', () => {
    const e = failure(plane(live('  bool b = a > 1')));
    expect(e.line).toBe(BODY_LINE + 1);
    expect(e.raw).toBe(
      '"a" changes as the scene runs, so it can\'t be used here; this needs a number fixed when the lesson compiles'
    );
  });

  it('refuses a live name in a compile-time prop', () => {
    const e = failure(plane(live('  circle c = (0, 0) { r: 1, ghost: { u: [a, 2] } }')));
    expect(e.line).toBe(BODY_LINE + 1);
    expect(e.raw).toContain('"a" changes as the scene runs');
  });

  it('refuses a live name in a drag target', () => {
    const e = failure(plane(live('  point p = (0, 0) { drag: xy -> (a + 1, u) }')));
    expect(e.line).toBe(BODY_LINE + 1);
    expect(e.raw).toBe(
      '"a" stands for an expression; a drag target has to be a param written by name'
    );
  });

  it('reports a typo in a live argument on the call line', () => {
    const e = failure(plane(`${DOT}m(tt)`));
    expect(e.line).toBe(BODY_LINE + 3);
    expect(e.raw).toBe('"tt" is not defined here — did you mean "t"?');
  });
});

describe('group <id> = <def>(args)', () => {
  const LADDER =
    'def ladder(th, len) {\n  line rail = (0, 0) -> (len * cos(rad(th)), len * sin(rad(th)))\n  point top = (len * cos(rad(th)), len * sin(rad(th)))\n}\n';

  it('groups the call and moves it', () => {
    const out = objects(plane(`${LADDER}group L = ladder(t, 10) { at: (1, 2) }`));
    expect(out.map((o) => o.group)).toEqual([['L'], ['L']]);
    expect(num(out[1].x, { t: 0 })).toBeCloseTo(11, 9);
    expect(num(out[1].y, { t: 0 })).toBeCloseTo(2, 9);
    expect(num(out[1].y, { t: 90 })).toBeCloseTo(12, 9);
  });

  it('works without a props block', () => {
    const out = objects(plane(`${LADDER}group L = ladder(30, 10)`));
    expect(out.map((o) => o.group)).toEqual([['L'], ['L']]);
    expect(out[1].x).toBeCloseTo(10 * Math.cos(Math.PI / 6), 9);
  });

  it('is the same as writing the call in a block', () => {
    const sugar = objects(plane(`${LADDER}group L = ladder(t, 10) { at: (1, 0) }`));
    const block = objects(plane(`${LADDER}group L { ladder(t, 10) } { at: (1, 0) }`));
    expect(sugar).toEqual(block);
  });

  it('reports an undefined macro on the group line', () => {
    const e = failure(plane('group L = nope(1)'));
    expect(e.line).toBe(BODY_LINE);
    expect(e.raw).toBe('undefined macro "nope"');
  });

  it('reports a wrong argument count on the group line', () => {
    const e = failure(plane(`${LADDER}group L = ladder(t) { at: (1, 0) }`));
    expect(e.line).toBe(BODY_LINE + 4);
    expect(e.raw).toBe('"ladder" expects 2 args, got 1');
  });
});
