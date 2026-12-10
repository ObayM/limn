import { describe, it, expect } from 'vitest';
import { compile } from '@/engine/lang';
import { CompileError } from '@/engine/lang/errors';
import { sceneSchema } from '@/engine/ir/schema';
import { axisTicks3 } from '@/engine/renderers/svg/coords3';

const scene = (body: string) =>
  compile(`scene space3 {\n  x: [-4, 4]\n  y: [-4, 4]\n  z: [-4, 4]\n${body}\n}`);

describe('a space3 scene', () => {
  it('carries all three domains into the ir', () => {
    const ir = scene('  point3 A = (1, 2, 3)');
    expect(ir.space.type).toBe('space3');
    expect(ir.space.zDomain).toEqual([-4, 4]);
    expect(sceneSchema.safeParse(ir).success).toBe(true);
  });

  it('insists on a z domain', () => {
    expect(() => compile('scene space3 {\n  x: [-1, 1]\n  y: [-1, 1]\n}')).toThrow(/needs z/);
  });

  it('refuses an empty or reversed range', () => {
    expect(() => compile('scene space3 {\n  x: [-1, 1]\n  y: [-1, 1]\n  z: [2, 1]\n}')).toThrow(
      /z: \[min, max\] needs min below max/
    );
    expect(() => compile('scene plane {\n  x: [1, 1]\n  y: [-1, 1]\n}')).toThrow(
      /x: \[min, max\] needs min below max/
    );
  });

  it('refuses z on a flat scene, so the mistake is caught not ignored', () => {
    expect(() => compile('scene plane {\n  x: [-1, 1]\n  y: [-1, 1]\n  z: [-1, 1]\n}')).toThrow(
      /space3/
    );
  });

  it('refuses a camera on a flat scene', () => {
    expect(() =>
      compile('scene plane {\n  x: [-1, 1]\n  y: [-1, 1]\n  camera: [30, 20]\n}')
    ).toThrow(/space3/);
  });

  it('takes a constant camera', () => {
    const ir = scene('  camera: [40, 20]\n  point3 A = (1, 1, 1)');
    expect(ir.space.camera).toEqual([40, 20]);
  });

  it('lets the camera bind to a param declared inside the scene', () => {
    const ir = scene('  param az = 30 { range: [0, 360] }\n  camera: [az, 20]');
    expect(ir.space.camera?.[0]).toMatchObject({ k: 'id', name: 'az' });
    expect(ir.space.camera?.[1]).toBe(20);
  });

  it('rejects a camera that is not two angles', () => {
    expect(() => scene('  camera: [30]')).toThrow(/azimuth, elevation/);
  });
});

describe('3d objects', () => {
  it('emits a point with its three coordinates and flags', () => {
    const ir = scene('  point3 A = (1, 2, 3) { guides, open, r: 4, label: "A" }');
    expect(ir.objects[0]).toMatchObject({
      type: 'point3',
      x: 1,
      y: 2,
      z: 3,
      guides: true,
      open: true,
      r: 4,
    });
  });

  it('needs a full triple, not a pair', () => {
    expect(() => scene('  point3 A = (1, 2)')).toThrow(/x, y, z/);
  });

  it('emits a segment from an arrow expression', () => {
    const ir = scene('  segment3 s = (0, 0, 0) -> (1, 2, 3) { arrow }');
    expect(ir.objects[0]).toMatchObject({
      type: 'segment3',
      x1: 0,
      z1: 0,
      x2: 1,
      z2: 3,
      arrow: true,
    });
  });

  it('tells you a segment needs the arrow form', () => {
    expect(() => scene('  segment3 s = (0, 0, 0)')).toThrow(/->/);
  });

  it('emits a face with every vertex', () => {
    const ir = scene('  polygon3 f = [(0,0,0), (1,0,0), (1,1,0)]');
    expect((ir.objects[0] as { points: unknown[] }).points).toHaveLength(3);
  });

  it('emits a plane from a normal and a point on it', () => {
    const ir = scene('  plane3 p { normal: (1, 2, 2), through: (0, 0, 1), size: 2 }');
    expect(ir.objects[0]).toMatchObject({ type: 'plane3', nx: 1, ny: 2, nz: 2, size: 2 });
  });

  it('refuses a plane with no normal', () => {
    expect(() => scene('  plane3 p { through: (0, 0, 0) }')).toThrow(/normal/);
  });

  it('refuses a plane with no point on it', () => {
    expect(() => scene('  plane3 p { normal: (1, 0, 0) }')).toThrow(/through/);
  });

  it('refuses a zero normal, which has no plane', () => {
    expect(() => scene('  plane3 p { normal: (0, 0, 0), through: (0, 0, 0) }')).toThrow(
      /zero vector/
    );
  });

  it('emits a label anchored in space', () => {
    const ir = scene('  label3 at (1, 1, 1) = "A"');
    expect(ir.objects[0]).toMatchObject({ type: 'label3', x: 1, y: 1, z: 1 });
  });

  it('interpolates live state into a 3d label', () => {
    const ir = scene(
      '  param t = 1 { range: [0, 3] }\n  point3 A = (t, 0, 0) { label: "x = ${t}" }'
    );
    expect(JSON.stringify(ir.objects[0])).toContain('parts');
  });

  it('still catches an undefined identifier inside a triple', () => {
    expect(() => scene('  point3 A = (nope, 0, 0)')).toThrow(CompileError);
  });

  it('validates against the scene schema for every 3d kind', () => {
    const ir = scene(
      [
        '  point3 A = (1, 1, 1) { guides }',
        '  segment3 s = (0,0,0) -> (1,1,1) { arrow }',
        '  polygon3 f = [(0,0,0), (1,0,0), (1,1,0)]',
        '  plane3 p { normal: (0, 0, 1), through: (0, 0, 0) }',
        '  label3 at (1, 1, 2) = "A"',
      ].join('\n')
    );
    const parsed = sceneSchema.safeParse(ir);
    expect(parsed.success, JSON.stringify(parsed.error?.issues)).toBe(true);
    expect(ir.objects.map((o) => o.type)).toEqual([
      'point3',
      'segment3',
      'polygon3',
      'plane3',
      'label3',
    ]);
  });
});

describe('arc3, an angle marked in space', () => {
  it('emits the corner and a point on each arm, corner in the middle', () => {
    const ir = scene(
      '  arc3 t = [(1, 0, 0), (0, 0, 0), (2, 2, 2)] { r: 0.6, label: "\\theta_x", color: accent }'
    );
    expect(ir.objects[0]).toMatchObject({
      type: 'arc3',
      ax: 1,
      ay: 0,
      az: 0,
      x: 0,
      y: 0,
      z: 0,
      bx: 2,
      by: 2,
      bz: 2,
      r: 0.6,
      label: '\\theta_x',
    });
    expect(sceneSchema.safeParse(ir).success).toBe(true);
  });

  it('lets the arms, the radius and show follow state', () => {
    const ir = scene(
      '  param h = 1 { range: [0, 3] }\n  bool on = true\n  arc3 t = [(0, 0, 1), (0, 0, 0), (2, 2, h)] { r: h / 2, show: on }'
    );
    const arc = ir.objects[0] as Record<string, unknown>;
    expect(arc.bz).toMatchObject({ k: 'id', name: 'h' });
    expect(typeof arc.r).toBe('object');
    expect(arc.visibleIf).toBeTruthy();
    expect(sceneSchema.safeParse(ir).success).toBe(true);
  });

  it('takes right for a square corner', () => {
    const ir = scene('  arc3 c = [(1, 0, 0), (0, 0, 0), (0, 0, 1)] { right }');
    expect(ir.objects[0]).toMatchObject({ type: 'arc3', right: true });
  });

  it('keeps a live value in its label', () => {
    const ir = scene(
      '  param h = 1 { range: [0, 3] }\n  arc3 t = [(0, 0, 1), (0, 0, 0), (2, 2, h)] { label: "${deg(acos(h))}" }'
    );
    expect(JSON.stringify(ir.objects[0])).toContain('parts');
  });

  it('needs exactly three points', () => {
    expect(() => scene('  arc3 t = [(1, 0, 0), (0, 0, 0)]')).toThrow(/three points/);
  });

  it('needs every point to be a triple', () => {
    expect(() => scene('  arc3 t = [(1, 0), (0, 0, 0), (0, 1, 0)]')).toThrow(/x, y, z/);
  });

  it('refuses an arm with no length', () => {
    expect(() => scene('  arc3 t = [(0, 0, 0), (0, 0, 0), (0, 1, 0)]')).toThrow(/length/);
  });

  it('refuses arms along one line, which span no plane', () => {
    expect(() => scene('  arc3 t = [(1, 0, 0), (0, 0, 0), (-2, 0, 0)]')).toThrow(/one line/);
  });

  it('refuses a radius that is not positive', () => {
    expect(() => scene('  arc3 t = [(1, 0, 0), (0, 0, 0), (0, 1, 0)] { r: 0 }')).toThrow(
      /r: must be/
    );
  });

  it('names a prop it does not know', () => {
    expect(() => scene('  arc3 t = [(1, 0, 0), (0, 0, 0), (0, 1, 0)] { radius: 1 }')).toThrow(
      /no "radius" property/
    );
  });

  it('still catches an undefined identifier in an arm', () => {
    expect(() => scene('  arc3 t = [(nope, 0, 0), (0, 0, 0), (0, 1, 0)]')).toThrow(CompileError);
  });
});

describe('a fixed label3, pinned to the frame', () => {
  it('sits at frame fractions with no depth', () => {
    const ir = scene(
      '  param t = 1 { range: [0, 3] }\n  label3 r at (0.05, 0.1) = "θ = ${t}°" { fixed, color: accent }'
    );
    const label = ir.objects[0] as Record<string, unknown>;
    expect(label).toMatchObject({ type: 'label3', fixed: true, x: 0.05, y: 0.1 });
    expect(label.z).toBeUndefined();
    expect(JSON.stringify(label.text)).toContain('parts');
    expect(sceneSchema.safeParse(ir).success).toBe(true);
  });

  it('takes a pair, not a point in space', () => {
    expect(() => scene('  label3 at (0.1, 0.1, 0.1) = "x" { fixed }')).toThrow(/\(u, v\)/);
  });

  it('refuses a fraction outside the frame', () => {
    expect(() => scene('  label3 at (1.5, 0.1) = "x" { fixed }')).toThrow(/0 to 1/);
  });

  it('still wants a triple without fixed', () => {
    expect(() => scene('  label3 at (0.1, 0.1) = "x"')).toThrow(/x, y, z/);
  });
});

describe('a draggable point3', () => {
  const ABC =
    '  param a = 0 { range: [-3, 3] }\n  param b = 0 { range: [-3, 3] }\n  param c = 0 { range: [-3, 3] }\n';

  it('moves along one world axis, writing one param', () => {
    const ir = scene(`${ABC}  point3 P = (a, 1, 2) { drag: x -> a }`);
    expect(ir.objects[0]).toMatchObject({ type: 'point3', draggable: { axis: 'x', bind: 'a' } });
    expect(sceneSchema.safeParse(ir).success).toBe(true);
  });

  it('moves across one axis plane, writing two params in order, snapped', () => {
    const ir = scene(`${ABC}  point3 P = (a, 1, c) { drag: xz -> (a, c), snap: 0.5 }`);
    expect(ir.objects[0]).toMatchObject({
      draggable: { axis: 'xz', bind: 'a', bind2: 'c', snap: 0.5 },
    });
    expect(sceneSchema.safeParse(ir).success).toBe(true);
  });

  it.each([
    ['a param that does not exist', 'point3 P = (a, 0, 0) { drag: x -> nope }', /no such state/],
    ['a bool', 'bool on = false\n  point3 P = (a, 0, 0) { drag: x -> on }', /"on" is a bool/],
    ['an axis that is not x, y or z', 'point3 P = (a, 0, 0) { drag: w -> a }', /x, y or z/],
    ['the same axis twice', 'point3 P = (a, 0, 0) { drag: xx -> (a, b) }', /x, y or z/],
    ['two axes but one param', 'point3 P = (a, b, 0) { drag: xy -> a }', /two axes.*two params/],
    [
      'one axis but two params',
      'point3 P = (a, b, 0) { drag: x -> (a, b) }',
      /one axis.*one param/,
    ],
    ['along(), which is for a flat point', 'point3 P = (a, 0, 0) { drag: along(Q) -> a }', /along/],
  ])('refuses %s', (_, line, message) => {
    expect(() => scene(`${ABC}  ${line}`)).toThrow(message);
  });

  it('refuses a clock, since only time moves it', () => {
    expect(() =>
      scene('  param ph = 0 { clock: 1, wrap: 1 }\n  point3 P = (ph, 0, 0) { drag: x -> ph }')
    ).toThrow(/"ph" is a clock/);
  });
});

describe('numbered 3d axes', () => {
  it('takes grid, the way a plane numbers its axes', () => {
    expect(scene('  grid').space.grid).toBe(true);
    expect(scene('').space.grid).toBeUndefined();
  });

  it('numbers every unit mark when there is room', () => {
    expect(axisTicks3([0, 5], 50)).toEqual({ marks: [1, 2, 3, 4, 5], labels: [1, 2, 3, 4] });
  });

  it('numbers fewer marks as the axis gets shorter on screen', () => {
    expect(axisTicks3([0, 5], 14).labels).toEqual([2, 4]);
    expect(axisTicks3([-4, 4], 6).labels).toEqual([-4]);
  });

  it('numbers nothing on an axis that points at the eye', () => {
    expect(axisTicks3([0, 5], 1).labels).toEqual([]);
  });

  it('leaves the arrow tip to the axis letter', () => {
    expect(axisTicks3([0, 5], 50).labels).not.toContain(5);
    expect(axisTicks3([0, 5.5], 50).labels).toContain(5);
  });
});
