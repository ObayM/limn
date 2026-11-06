import { describe, it, expect } from 'vitest';
import { compile, compileLesson } from '@/engine/lang';
import { sceneSchema } from '@/engine/ir/schema';
import { lessonSchema } from '@/engine/ir/lesson';
import { solveScene } from '@/engine/magnet/scene';
import { magnetNames } from '@/engine/magnet/parts';
import { verifyLesson } from '@/engine/verify';

const magnet = (body: string, head = '') =>
  compile(`scene magnet {\n  x: [-8, 8]\n  y: [-5, 5]\n${head}${body}\n}`);
const fails = (body: string, re: RegExp, head = '') => expect(() => magnet(body, head)).toThrow(re);
const start = (ir: ReturnType<typeof magnet>) =>
  Object.fromEntries(Object.entries(ir.state).map(([k, d]) => [k, d.init]));
const read = (ir: ReturnType<typeof magnet>, scope = start(ir)) =>
  solveScene(ir.objects, scope, ir.space).scope;

const TWO = `  param px = 4 { range: [-7, 7] }
  choice way = "out" { options: ["in", "out"] }
  wire W1 = (-3, 0) { I: 2, flow: way }
  wire W2 = (3, 0) { I: 3, flow: out }
  wire L = (-6, 3) -> (6, 3) { I: 5 }
  field earth { B: 2e-5, dir: 0 }
  probe P = (px, 0) { compass, arrow }`;

describe('a magnet scene', () => {
  it('compiles to sources on a to-scale space with no axes', () => {
    const ir = magnet(TWO);
    expect(sceneSchema.safeParse(ir).success).toBe(true);
    expect(ir.space).toMatchObject({ type: 'magnet', axes: false, aspect: 'equal' });
    const own = ir.objects.filter((o) => o.type !== 'fieldlines').map((o) => [o.id, o.type]);
    expect(own).toEqual([
      ['W1', 'wire'],
      ['W2', 'wire'],
      ['L', 'wire'],
      ['earth', 'field'],
      ['P', 'probe'],
    ]);
    expect(ir.objects[2]).toMatchObject({ x1: -3 });
  });

  it('draws field lines for each wire through the page and each magnet, and puts them under', () => {
    const ir = magnet(
      '  wire A = (0, 0) { I: 1, flow: in }\n  magnet M = (1, 1) -> (3, 1)\n  wire B = (-3, 0) -> (3, 0) { I: 1 }'
    );
    expect(ir.objects.map((o) => o.id)).toEqual(['A_lines', 'M_lines', 'A', 'M', 'B']);
    expect(ir.objects[0]).toMatchObject({ type: 'fieldlines', of: 'A', count: 8 });
  });

  it('takes the number of lines, and none at all with 0', () => {
    expect(magnet('  wire A = (0, 0) { I: 1, flow: in }', '  lines: 5\n').objects[0]).toMatchObject(
      {
        count: 5,
      }
    );
    const none = magnet('  wire A = (0, 0) { I: 1, flow: in }', '  lines: 0\n');
    expect(none.objects.map((o) => o.id)).toEqual(['A']);
  });

  it('takes a unit and a permeability on their own lines', () => {
    const ir = magnet(
      '  wire A = (0, 0) { I: 1, flow: in }',
      '  unit: m\n  mu: 2 * 4 * PI * 1e-7\n'
    );
    expect(ir.space).toMatchObject({ unit: 'm' });
    expect(ir.space.mu).toBeDefined();
    const w = (u: string, extra = '') =>
      read(
        magnet(
          '  wire A = (0, 0) { I: 3, flow: out }\n  probe P = (5, 0) {}',
          `  unit: ${u}\n${extra}`
        )
      ).B_P;
    expect(w('cm')).toBeCloseTo(1.2e-5, 14);
    expect(w('m')).toBeCloseTo(1.2e-7, 16);
    expect(w('cm', '  mu: 8 * PI * 1e-7\n')).toBeCloseTo(2.4e-5, 14);
  });

  it('lets a draggable point move a probe through a param', () => {
    const ir = magnet(
      '  param px = 4 { range: [-7, 7] }\n  wire A = (0, 0) { I: 3, flow: out }\n  probe P = (px, 0) {}\n  point h = (px, 0) { drag: x -> px }'
    );
    expect(read(ir, { px: 5 }).B_P).toBeCloseTo(1.2e-5, 14);
    expect(read(ir, { px: 10 }).B_P).toBeCloseTo(6e-6, 14);
  });
});

describe('the readings', () => {
  const ir = magnet(TWO);
  const scope = read(ir);

  it('are named after the probes and the wires, and are all in scope', () => {
    expect(magnetNames(ir.objects).sort()).toEqual(Object.keys(scope).sort());
    expect(Object.keys(scope)).toContain('B_W1_P');
  });

  it('add the three-vector up over every source', () => {
    expect(scope.Bx_P).toBeCloseTo(2e-5, 14);
    expect(scope.By_P).toBeCloseTo((2e-7 * 2) / 0.07 + (2e-7 * 3) / 0.01, 14);
    expect(scope.Bz_P).toBeCloseTo((-2e-7 * 5) / 0.03, 14);
    expect(scope.B_P).toBeCloseTo(
      Math.hypot(scope.Bx_P as number, scope.By_P as number, scope.Bz_P as number),
      14
    );
  });

  it('give each wire its own share', () => {
    expect(scope.B_W1_P).toBeCloseTo((2e-7 * 2) / 0.07, 14);
    expect(scope.B_W2_P).toBeCloseTo((2e-7 * 3) / 0.01, 14);
    expect(scope.B_L_P).toBeCloseTo((2e-7 * 5) / 0.03, 14);
  });

  it('follow a choice that flips a wire, and a show: that takes one away', () => {
    const flipped = read(ir, { px: 4, way: 'in' });
    expect(flipped.B_W1_P).toBe(scope.B_W1_P);
    expect(flipped.By_P).toBeLessThan(scope.By_P as number);
    const gone = magnet(
      '  bool on = true\n  wire A = (0, 0) { I: 3, flow: out, show: on }\n  probe P = (5, 0) {}'
    );
    expect(read(gone, { on: true }).B_P).toBeGreaterThan(0);
    expect(read(gone, { on: false }).B_P).toBe(0);
  });

  it('leave a bar magnet out of the tesla', () => {
    const only = magnet('  magnet M = (-2, 0) -> (2, 0)\n  probe P = (0, 3) {}');
    expect(read(only).B_P).toBe(0);
  });

  it('work in a label, with sci for the size they are', () => {
    const labelled = magnet(
      '  wire A = (0, 0) { I: 3, flow: out }\n  probe P = (5, 0) {}\n  label at (0, 4) = "B = ${sci(B_P, 2)} T"'
    );
    expect(JSON.stringify(labelled.objects.find((o) => o.type === 'label'))).toContain('B_P');
  });
});

describe('what the compiler refuses', () => {
  const A = '  wire A = (0, 0) { I: 1, flow: out }';

  it('wants a direction on a wire through the page, and refuses one on a wire in the page', () => {
    fails('  wire A = (0, 0) { I: 1 }', /needs flow: in or out/);
    fails('  wire A = (0, 0) { I: 1, flow: sideways }', /"sideways" is not in, out or a choice/);
    fails('  wire A = (0, 0) -> (3, 0) { I: 1, flow: in }', /flow: is for a wire through the page/);
  });

  it('wants a current, a name, and the right number of points on a wire', () => {
    fails('  wire A = (0, 0) { flow: in }', /needs I:/);
    fails('  wire (0, 0) { I: 1, flow: in }', /needs a name/);
    fails('  wire A = (0, 0) -> (1, 0) -> (2, 0) { I: 1 }', /one point .* or two/);
    fails('  wire A = (0, 0) -> (0, 0) { I: 1 }', /starts and ends at the same point/);
  });

  it('checks a choice used as a direction offers only in and out', () => {
    fails(
      '  choice c = "in" { options: ["in", "up"] }\n  wire A = (0, 0) { I: 1, flow: c }',
      /choice "c" offers "up"/
    );
  });

  it('wants a field to have a strength and a direction, and a region with an area', () => {
    fails('  field F { dir: in }', /field needs B:/);
    fails('  field F { B: 1e-5 }', /field needs dir:/);
    fails('  field F { B: 1e-5, dir: in, region: (0, 0) -> (0, 3) }', /region: has no area/);
    fails('  field F { B: 1e-5, dir: in, region: 4 }', /region: is a rectangle/);
    expect(
      magnet('  field F { B: 1e-5, dir: in, region: (0, 0) -> (3, 3) }').objects[0]
    ).toMatchObject({
      region: [0, 0, 3, 3],
    });
  });

  it('wants a magnet to have two different ends, and a probe one point', () => {
    fails('  magnet M = (1, 1) -> (1, 1)', /starts and ends at the same point/);
    fails('  magnet M = (1, 1)', /magnet goes between two points/);
    fails('  probe P = (1, 1) -> (2, 2)', /probe is one point/);
  });

  it('refuses two wires through the page in one place, and names used twice', () => {
    fails(`${A}\n  wire B = (0, 0) { I: 2, flow: in }`, /wire B is on top of wire A/);
    fails(`${A}\n  wire A = (2, 0) { I: 2, flow: in }`, /two things are called "A"/);
    fails(`${A}\n  probe A_lines = (2, 0) {}`, /is the field lines of A/);
  });

  it('suggests the name of a reading that is not there', () => {
    fails(
      `${A}\n  probe P = (3, 0) {}\n  label at (0, 3) = "\${B_Q}"`,
      /"B_Q" is not defined here.*did you mean/i
    );
    fails(
      `${A}\n  probe P = (3, 0) {}\n  label at (0, 3) = "\${B_A_Q}"`,
      /"B_A_Q" is not defined here/
    );
  });

  it('will not let a reading place a source, which would be circular', () => {
    fails(
      `${A}\n  probe P = (3, 0) {}\n  wire C = (B_P, 4) { I: 1, flow: in }`,
      /"B_P" is read off the field/
    );
    fails(
      `${A}\n  probe P = (3, 0) {}\n  probe Q = (1, 1) { arrow, show: B_P > 0 }`,
      /"B_P" is read off the field/
    );
  });

  it('refuses state that shadows a reading', () => {
    fails(`  param B_P = 1\n${A}\n  probe P = (3, 0) {}`, /"B_P" is worked out from the field/);
  });

  it('has no grid, axes or zoom, a unit that is cm or m, and a whole number of lines', () => {
    fails(A, /no grid/, '  grid\n');
    fails(A, /unit: is cm or m/, '  unit: km\n');
    fails(A, /lines: is how many field lines/, '  lines: 99\n');
    fails(A, /lines: is how many field lines/, '  lines: 2.5\n');
    expect(() => compile('scene magnet {\n  x: [-p, p]\n  y: [-5, 5]\n  param p = 5\n}')).toThrow(
      /cannot zoom/
    );
  });

  it('keeps these out of repeat, reveal, fades and morphs', () => {
    fails('  repeat i in range(0, 1) {\n    wire (0, 0) { I: 1, flow: in }\n  }', /use for/);
    fails(`  reveal {\n    probe P = (1, 1) {}\n  }`, /cannot be revealed/);
    fails('  wire A = (0, 0) { I: 1, flow: in, alpha: 0.5 }', /use show: instead of alpha:/);
    fails('  wire A = (0, 0) { I: 1, flow: in, signs }', /signs: only a battery/);
    fails('  magnet M = (0, 0) -> (1, 0) { draw: 0.5 }', /magnet has no "draw" property/);
    fails(
      '  wire A = (0, 0) { I: 1, flow: in }\n  label t at (1, 1) = "x"\n  param m = 0\n  morph A -> t { by: m }',
      /either in the scene or not/
    );
  });

  it('refuses an unknown prop with a suggestion', () => {
    fails('  probe P = (1, 1) { compas }', /probe has no "compas" property/);
    fails('  wire A = (0, 0) { I: 1, flow: in, curent: 2 }', /wire has no "curent" property/);
  });
});

describe('sources only in a magnet scene, and circuit wires only in a circuit', () => {
  it('refuses a field, magnet or probe anywhere else', () => {
    const plane = (o: string) => `scene plane {\n  x: [0, 1]\n  y: [0, 1]\n  ${o}\n}`;
    expect(() => compile(plane('field F { B: 1, dir: in }'))).toThrow(
      /field only works inside a scene magnet/
    );
    expect(() => compile(plane('magnet M = (0, 0) -> (1, 0)'))).toThrow(
      /magnet only works inside a scene magnet/
    );
    expect(() => compile(plane('probe P = (0, 0) {}'))).toThrow(
      /probe only works inside a scene magnet/
    );
  });

  it('keeps the circuit probe flag and the circuit wire as they were', () => {
    const circuit = compile(
      'scene circuit {\n  x: [-1, 5]\n  y: [-1, 5]\n  probe\n  battery B = (0, 0) -> (0, 4) { emf: 6 }\n  wire (0, 4) -> (4, 4)\n  resistor R = (4, 4) -> (4, 0) { ohm: 3 }\n  wire (4, 0) -> (0, 0)\n}'
    );
    expect(circuit.space.probe).toBe(true);
    expect(circuit.objects.every((o) => o.type === 'part')).toBe(true);
    expect(() =>
      compile(
        'scene circuit {\n  x: [-1, 5]\n  y: [-1, 5]\n  wire W = (0, 0) { I: 3, flow: in }\n}'
      )
    ).toThrow(/I: isn't supported in a circuit scene yet, only in a magnet/);
    expect(() => magnet('  battery B = (0, 0) -> (0, 4) { emf: 6 }')).toThrow(
      /battery only works inside a scene circuit/
    );
    expect(() =>
      compile('scene plane {\n  x: [0, 1]\n  y: [0, 1]\n  wire W = (0, 0) { I: 3, flow: in }\n}')
    ).toThrow(/wire only works inside a scene circuit/);
  });
});

describe('magnet scenes in lessons', () => {
  const SCENE = `    scene magnet {
      x: [-4, 24]
      y: [-6, 6]
      param px = 4 { range: [-3, 23], step: 0.1 }
      wire W1 = (0, 0) { I: 2, flow: out }
      wire W2 = (20, 0) { I: 3, flow: out }
      probe P = (px, 0) { arrow }
      point h = (px, 0) { drag: x -> px, snap: 0.1 }
    }`;
  const lesson = (body: string, scene = SCENE) =>
    lessonSchema.parse(
      compileLesson(`lesson "L" {\n  slide "S" {\n    id: "s"\n${scene}\n${body}\n  }\n}`)
    );

  it('lets a goal wait on the field at a probe', () => {
    const s = lesson('    goal "find the neutral point" { when: B_P < 1e-7 }').slides[0];
    expect(s.goals?.[0].when).toMatchObject({ k: 'bin' });
  });

  it('refuses a goal on a reading there is no probe for', () => {
    expect(() => lesson('    goal "x" { when: B_Q < 1e-7 }')).toThrow(/B_Q/);
  });

  it('judges the goal at the neutral point 8 cm from the 2 A wire, before publishing', () => {
    const codes = (showme: string) =>
      verifyLesson(lesson(`    goal "x" { when: B_P < 1e-9, showme: { px: ${showme} } }`)).map(
        (f) => f.code
      );
    expect(codes('8')).not.toContain('V_SHOWME_MISSES');
    expect(codes('9')).toContain('V_SHOWME_MISSES');
  });

  it('flags a goal that is already met at the start', () => {
    const met = verifyLesson(
      lesson('    goal "x" { when: B_P < 1e-9 }', SCENE.replace('param px = 4', 'param px = 8'))
    ).map((f) => f.code);
    expect(met).toContain('V_GOAL_MET_AT_LOAD');
  });

  it('lets text read a reading with ${}', () => {
    const s = lesson('    > The field here is ${sci(B_P, 2)} T.\n    goal "x" { when: B_P < 1e-9 }')
      .slides[0];
    expect(JSON.stringify(s)).toContain('B_P');
  });

  it('lets the scene beside a magnet read its readings, and wants the magnet first', () => {
    const plane = `    scene plane {
      x: [0, 10]
      y: [0, 3]
      point Q = (1, 1)
      label at (5, 2) = "\${B_P}"
    }`;
    expect(lesson('', `${SCENE}\n${plane}`).slides[0].pane).toBeDefined();
    expect(() => lesson('', `${plane}\n${SCENE}`)).toThrow(/put the magnet first/);
    expect(() => lesson('', `${SCENE}\n${SCENE.replace('px', 'qx')}`)).toThrow(/one magnet/);
  });
});
