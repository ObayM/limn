import { describe, it, expect } from 'vitest';
import { compile, compileLesson } from '@/engine/lang';
import { sceneSchema } from '@/engine/ir/schema';
import { lessonSchema } from '@/engine/ir/lesson';
import { circuitReference, solveScene } from '@/engine/circuit/scene';
import { circuitNames, nodeKey } from '@/engine/circuit/parts';
import { verifyLesson } from '@/engine/verify';
import { evenGap } from '@/engine/renderers/svg/circuit/Beads';

const LOOP = `  battery B = (0, 0) -> (0, 4) { emf: 12 }
  wire (0, 4) -> (4, 4)
  switch S = (4, 4) -> (8, 4) { closed: k }
  resistor R1 = (8, 4) -> (8, 0) { ohm: R }
  lamp L = (8, 0) -> (4, 0) { ohm: 2 }
  ammeter A = (4, 0) -> (0, 0)`;

const circuit = (body: string) =>
  compile(`scene circuit {\n  x: [-1, 9]\n  y: [-1, 5]\n${body}\n}`);
const loop = (extra = '') =>
  circuit(`  bool k = true\n  param R = 4 { range: [1, 10] }\n${LOOP}\n${extra}`);

describe('a circuit scene', () => {
  it('compiles to parts on a to-scale space with no axes', () => {
    const ir = loop();
    expect(sceneSchema.safeParse(ir).success).toBe(true);
    expect(ir.space).toMatchObject({ type: 'circuit', axes: false, aspect: 'equal' });
    const kinds = ir.objects.map((o) => (o.type === 'part' ? o.kind : o.type));
    expect(kinds).toEqual(['battery', 'wire', 'switch', 'resistor', 'lamp', 'ammeter']);
    expect(ir.objects[2]).toMatchObject({ kind: 'switch', bind: 'k' });
  });

  it('solves the loop and exposes readings named after the parts', () => {
    const { scope } = solveScene(loop().objects, { k: true, R: 4 });
    expect(scope).toMatchObject({ I_R1: 2, V_R1: 8, P_R1: 16, I_A: 2, V_L: 4, Req: 6 });
    expect(scope.short).toBe(false);
  });

  it('puts the whole battery voltage across an open switch', () => {
    const { scope } = solveScene(loop().objects, { k: false, R: 4 });
    expect(scope.I_R1).toBe(0);
    expect(scope.V_S).toBe(12);
    expect(scope.Req).toBe(Infinity);
  });

  it('reports a battery current that flows from - to + as positive', () => {
    const { I } = solveScene(loop().objects, { k: true, R: 4 });
    expect(I.B).toBeCloseTo(2, 12);
    expect(I.R1).toBeCloseTo(2, 12);
  });

  it('lets a label read a part before or after it is declared', () => {
    const ir = circuit(
      `  label at (4, 2) = "I = \${I_R1} A"\n  bool k = true\n  param R = 4\n${LOOP}`
    );
    expect(ir.objects[0]).toMatchObject({ type: 'label' });
  });

  it('catches a reading that names no part, with a suggestion', () => {
    expect(() => loop('  label at (4, 2) = "${I_R2}"')).toThrow(/"I_R2" is not defined.*I_R1/);
  });

  it('splits a bent wire into straight pieces that join', () => {
    const ir = circuit(`  battery B = (0, 0) -> (0, 4) { emf: 6 }
  wire (0, 4) -> (4, 4) -> (4, 0)
  resistor R = (4, 0) -> (0, 0) { ohm: 3 }`);
    expect(ir.objects.filter((o) => o.type === 'part' && o.kind === 'wire')).toHaveLength(2);
    expect(solveScene(ir.objects, {}).scope.I_R).toBe(2);
  });

  it('takes a part out of the circuit while it is hidden', () => {
    const ir = circuit(`  bool both = false
  battery B = (0, 0) -> (0, 4) { emf: 6 }
  wire (0, 4) -> (4, 4)
  lamp L1 = (4, 4) -> (4, 0) { ohm: 6 }
  wire (4, 4) -> (6, 4)
  lamp L2 = (6, 4) -> (6, 0) { ohm: 6, show: both }
  wire (6, 0) -> (4, 0)
  wire (4, 0) -> (0, 0)`);
    expect(solveScene(ir.objects, { both: false }).scope.I_B).toBe(1);
    expect(solveScene(ir.objects, { both: true }).scope.I_B).toBe(2);
    expect(solveScene(ir.objects, { both: false }).scope.I_L2).toBe(0);
  });

  it('counts a junction only where three shown parts meet', () => {
    const ir = circuit(`  bool two = false
  battery B = (0, 0) -> (0, 4) { emf: 6 }
  wire (0, 4) -> (4, 4)
  lamp L1 = (4, 4) -> (4, 0) { ohm: 6 }
  wire (4, 4) -> (6, 4) { show: two }
  lamp L2 = (6, 4) -> (6, 0) { ohm: 6, show: two }
  wire (6, 0) -> (4, 0) { show: two }
  wire (4, 0) -> (0, 0)`);
    const corner = nodeKey([4, 4]);
    expect(solveScene(ir.objects, { two: false }).degree[corner]).toBe(2);
    expect(solveScene(ir.objects, { two: true }).degree[corner]).toBe(3);
  });

  it('lights lamps relative to the brightest one at the start unless told', () => {
    expect(circuitReference(loop()).full.L).toBe(8);
    const fixed = circuit(`  battery B = (0, 0) -> (0, 4) { emf: 6 }
  lamp L = (0, 4) -> (0, 0) { ohm: 6, full: 12 }`);
    expect(circuitReference(fixed).full.L).toBe(12);
  });

  it('finds the brightness reference with switches closed if the circuit starts open', () => {
    const ir = circuit(`  bool k = false\n  param R = 4\n${LOOP}`);
    expect(circuitReference(ir).full.L).toBe(8);
  });

  it('names readings for every named part plus Req for a single battery', () => {
    const names = circuitNames(loop('  node a = (8, 4)').objects);
    expect(names).toContain('I_S');
    expect(names).toContain('V_a');
    expect(names).not.toContain('I_a');
    expect(names).toContain('Req');
    expect(names).toContain('short');
  });

  it('reads a node potential against the battery - terminal', () => {
    const { scope } = solveScene(loop('  node a = (8, 0)').objects, { k: true, R: 4 });
    expect(scope.V_a).toBeCloseTo(4, 12);
  });

  it('rounds readings so equal currents compare equal', () => {
    const ir = circuit(`  param r = 2
  battery B = (0, 0) -> (0, 4) { emf: 12, rin: 1 }
  resistor R1 = (0, 4) -> (4, 4) { ohm: r }
  resistor R2 = (4, 4) -> (0, 0) { ohm: 3 }`);
    expect(solveScene(ir.objects, { r: 2 }).scope).toMatchObject({ I_R1: 2, Req: 5 });
    const at4 = solveScene(ir.objects, { r: 4 }).scope;
    expect(at4.I_R1).toBe(at4.I_R2);
  });

  it('scales potential colours to the biggest emf a slider can reach', () => {
    const ir = circuit(`  param e = 2 { range: [0, 12] }
  battery B = (0, 0) -> (0, 4) { emf: e }
  resistor R = (0, 4) -> (0, 0) { ohm: 4 }`);
    expect(circuitReference(ir).vmax).toBe(12);
  });

  it('lines beads up along a series chain so they flow round corners', () => {
    const ir = circuit(`  battery B = (0, 0) -> (0, 4) { emf: 6 }
  wire (0, 4) -> (4, 4)
  resistor R = (4, 0) -> (4, 4) { ohm: 3 }
  wire (4, 0) -> (0, 0)`);
    const { chain } = circuitReference(ir);
    const ids = ir.objects.map((o) => o.id);
    const at = ids.map((id) => chain[id]);
    expect(at.map((c) => c.sense)).toEqual([1, 1, -1, 1]);
    const ends = [0, 4, 8, 12];
    const froms = at.map((c, i) => (c.sense === 1 ? c.at : c.at - 4) === ends[i]);
    expect(froms).toEqual([true, true, true, true]);
  });

  it('scales bead speed to the biggest current at the start', () => {
    expect(circuitReference(loop()).iref).toBe(2);
  });

  it('finds a bead speed scale even when the circuit starts with no current', () => {
    const ir = circuit(`  param u = 0 { range: [0, 12] }
  battery B = (0, 0) -> (0, 4) { emf: u }
  resistor R = (0, 4) -> (0, 0) { ohm: 1000 }`);
    expect(circuitReference(ir).iref).toBeCloseTo(0.012, 12);
  });

  it('spaces beads evenly round a single loop', () => {
    const { chain } = circuitReference(loop());
    expect(Object.values(chain).every((c) => c.loop === 24)).toBe(true);
    const gap = evenGap(938.67);
    expect(938.67 / gap).toBeCloseTo(Math.round(938.67 / gap), 9);
    expect(evenGap(undefined)).toBe(24);
  });

  it('flags a short and leaves every reading unknown', () => {
    const ir = circuit(`  battery B = (0, 0) -> (0, 4) { emf: 6 }
  wire (0, 4) -> (0, 0)`);
    const { scope } = solveScene(ir.objects, {});
    expect(scope.short).toBe(true);
    expect(scope.I_B).toBeNaN();
  });
});

describe('circuit compile errors', () => {
  const fails = (body: string, msg: RegExp) => expect(() => circuit(body)).toThrow(msg);

  it('keeps parts inside a circuit scene', () => {
    expect(() =>
      compile(
        'scene plane {\n  x: [0, 4]\n  y: [0, 4]\n  resistor R = (0, 0) -> (4, 0) { ohm: 1 }\n}'
      )
    ).toThrow(/scene circuit/);
  });

  it('needs a battery', () => {
    fails('  resistor R = (0, 0) -> (4, 0) { ohm: 1 }', /needs a battery/);
  });

  it('catches a loose end', () => {
    fails(
      '  battery B = (0, 0) -> (0, 4) { emf: 6 }\n  resistor R = (0, 4) -> (4, 4) { ohm: 1 }\n  wire (0, 0) -> (4, 0)',
      /loose end at \(4, 4\)/
    );
  });

  it('catches a part that ends in the middle of a wire', () => {
    fails(
      `  battery B = (0, 0) -> (0, 4) { emf: 6 }
  wire (0, 4) -> (8, 4) -> (8, 0) -> (0, 0)
  resistor R = (4, 4) -> (4, 0) { ohm: 1 }`,
      /in the middle of the wire.*split that at \(4, 4\)/
    );
  });

  it('refuses two parts with one name', () => {
    fails(
      '  battery B = (0, 0) -> (0, 4) { emf: 6 }\n  resistor R = (0, 4) -> (4, 4) { ohm: 1 }\n  resistor R = (4, 4) -> (0, 0) { ohm: 1 }',
      /two parts are called "R"/
    );
  });

  it('wants the values each part needs', () => {
    fails('  battery B = (0, 0) -> (0, 4)', /battery needs emf:/);
    fails(
      '  battery B = (0, 0) -> (0, 4) { emf: 6 }\n  lamp L = (0, 4) -> (0, 0)',
      /lamp needs ohm:/
    );
    fails(
      '  battery B = (0, 0) -> (0, 4) { emf: 6 }\n  switch S = (0, 4) -> (0, 0)',
      /switch needs closed:/
    );
  });

  it('only lets a wire bend, and never a named one', () => {
    fails('  battery B = (0, 0) -> (0, 4) -> (4, 4) { emf: 6 }', /only a wire can bend/);
    fails(
      '  battery B = (0, 0) -> (0, 4) { emf: 6 }\n  wire w = (0, 4) -> (4, 4) -> (0, 0)',
      /cannot be named/
    );
  });

  it('takes a probe flag, and only on a circuit', () => {
    expect(loop('  probe').space.probe).toBe(true);
    expect(loop().space.probe).toBeUndefined();
    expect(() => compile('scene plane {\n  x: [0, 1]\n  y: [0, 1]\n  probe\n}')).toThrow(
      /probe: only means something in a scene circuit/
    );
  });

  it('lets two show: alternatives meet in the middle of each other', () => {
    const ir = circuit(`  bool split = false
  battery B = (0, 0) -> (0, 4) { emf: 6 }
  wire (0, 4) -> (8, 4) { show: not split }
  wire (0, 4) -> (4, 4) -> (8, 4) { show: split }
  resistor R1 = (4, 4) -> (4, 0) { ohm: 2, show: split }
  resistor R2 = (8, 4) -> (8, 0) { ohm: 3 }
  wire (8, 0) -> (4, 0) -> (0, 0)`);
    expect(solveScene(ir.objects, { split: false }).scope.I_R2).toBe(2);
  });

  it('still catches a mid-wire join when the two show: conditions can both hold', () => {
    fails(
      `  bool split = false
  battery B = (0, 0) -> (0, 4) { emf: 6 }
  wire (0, 4) -> (8, 4) { show: not split }
  wire (0, 4) -> (4, 4) -> (8, 4) { show: split }
  resistor R1 = (4, 4) -> (4, 0) { ohm: 2, show: not split }
  resistor R2 = (8, 4) -> (8, 0) { ohm: 3 }
  wire (8, 0) -> (4, 0) -> (0, 0)`,
      /in the middle of/
    );
  });

  describe('layouts picked with a choice', () => {
    const layouts = (
      opts: string,
      when: [string, string, string]
    ) => `  choice mode = "series" { options: [${opts}] }
  picker mode { label: "layout" }
  battery B = (0, 0) -> (0, 4) { emf: 6 }
  wire (0, 4) -> (8, 4)
  resistor Rs = (8, 4) -> (8, 0) { ohm: 4, show: ${when[0]} }
  resistor Rp1 = (8, 4) -> (8, 2) { ohm: 2, show: ${when[1]} }
  resistor Rp2 = (8, 2) -> (8, 0) { ohm: 2, show: ${when[2]} }
  wire (8, 0) -> (0, 0)`;

    it('lets two layouts gated by different options meet in the middle of each other', () => {
      const ir = circuit(
        layouts('"series", "parallel"', [
          'mode == "series"',
          'mode == "parallel"',
          'mode == "parallel"',
        ])
      );
      expect(solveScene(ir.objects, { mode: 'series' }).scope.I_Rs).toBe(1.5);
      expect(solveScene(ir.objects, { mode: 'parallel' }).scope.I_Rp1).toBe(1.5);
    });

    it('tells apart options of a choice with more than two', () => {
      circuit(
        layouts('"series", "parallel", "off"', [
          'mode == "series"',
          'mode != "series"',
          'mode != "series"',
        ])
      );
    });

    it('still catches the join when some option shows both layouts', () => {
      fails(
        layouts('"series", "parallel", "both"', [
          'mode != "parallel"',
          'mode != "series"',
          'mode != "series"',
        ]),
        /in the middle of/
      );
    });

    it('still gives up on a number param', () => {
      fails(
        `  param n = 1 { range: [0, 2], step: 1 }
  battery B = (0, 0) -> (0, 4) { emf: 6 }
  wire (0, 4) -> (8, 4)
  resistor Rs = (8, 4) -> (8, 0) { ohm: 4, show: n < 1 }
  resistor Rp1 = (8, 4) -> (8, 2) { ohm: 2, show: n > 1 }
  resistor Rp2 = (8, 2) -> (8, 0) { ohm: 2, show: n > 1 }
  wire (8, 0) -> (0, 0)`,
        /in the middle of/
      );
    });

    it('gives up when the choices multiply past 256 layouts', () => {
      const pair = (n: number) => {
        const opts = Array.from({ length: n }, (_, i) => `"o${i}"`).join(', ');
        return `  choice a = "o0" { options: [${opts}] }
  choice b = "o0" { options: [${opts}] }
  battery B = (0, 0) -> (0, 4) { emf: 6 }
  wire (0, 4) -> (8, 4)
  resistor Rs = (8, 4) -> (8, 0) { ohm: 4, show: a == "o0" }
  resistor Rp1 = (8, 4) -> (8, 2) { ohm: 2, show: a != "o0" and b != "o1" }
  resistor Rp2 = (8, 2) -> (8, 0) { ohm: 2, show: a != "o0" and b != "o1" }
  wire (8, 0) -> (0, 0)`;
      };
      circuit(pair(16));
      fails(pair(17), /in the middle of/);
    });
  });

  it('has no grid or axes', () => {
    fails('  grid\n  battery B = (0, 0) -> (0, 4) { emf: 6 }', /no grid/);
  });

  it('keeps a node on the circuit', () => {
    fails(
      '  battery B = (0, 0) -> (0, 4) { emf: 6 }\n  wire (0, 4) -> (0, 0)\n  node a = (3, 3)',
      /node a .* is not where any parts meet/
    );
  });

  it('will not let a reading set up a part, which would be circular', () => {
    fails(
      `  battery B = (0, 0) -> (0, 4) { emf: 12 }
  resistor R1 = (0, 4) -> (4, 4) { ohm: 4 }
  resistor R2 = (4, 4) -> (0, 0) { ohm: 1 + V_R1 }`,
      /"V_R1" is read off the circuit/
    );
    fails(
      `  battery B = (0, 0) -> (0, 4) { emf: 12 }
  resistor R1 = (0, 4) -> (0, 0) { ohm: 4 }
  lamp L = (0, 4) -> (0, 0) { ohm: 4, show: I_R1 > 1 }`,
      /"I_R1" is read off the circuit/
    );
  });

  it('keeps parts out of repeat and reveal, and away from fades and morphs', () => {
    const base =
      '  battery B = (0, 0) -> (0, 4) { emf: 12 }\n  resistor R = (0, 4) -> (0, 0) { ohm: 4 }\n';
    fails(
      `${base}  repeat i in range(0, 1) {\n    lamp (0, 4) -> (0, 0) { ohm: 2 }\n  }`,
      /use for/
    );
    fails(`${base}  reveal {\n    wire (0, 4) -> (0, 0)\n  }`, /cannot be revealed/);
    fails(`${base}  lamp L = (0, 4) -> (0, 0) { ohm: 2, alpha: 0.5 }`, /use show:/);
    fails(
      `${base}  lamp L = (0, 4) -> (0, 0) { ohm: 2 }\n  label t at (1, 1) = "x"\n  param m = 0\n  morph L -> t { by: m }`,
      /circuit part is either in or out/
    );
  });

  it('refuses state that shadows a reading', () => {
    fails(
      '  param I_R = 1\n  battery B = (0, 0) -> (0, 4) { emf: 6 }\n  resistor R = (0, 4) -> (0, 0) { ohm: 1 }',
      /"I_R" is worked out from the circuit/
    );
  });
});

describe('circuits in lessons', () => {
  const SCENE = `    scene circuit {
      x: [-1, 9]
      y: [-1, 5]
      bool k = false
      param R = 4
${LOOP.replace(/^/gm, '    ')}
    }`;
  const lesson = (body: string) =>
    lessonSchema.parse(compileLesson(`lesson "L" {\n  slide "S" {\n${SCENE}\n${body}\n  }\n}`));

  it('lets a goal wait on a reading', () => {
    const s = lesson('    goal "light it" { when: I_L > 0 }').slides[0];
    expect(s.goals?.[0].when).toMatchObject({ k: 'bin' });
  });

  it('still refuses a showme that sets a reading', () => {
    expect(() => lesson('    goal "x" { when: I_L > 0, showme: { I_L: 2 } }')).toThrow(
      /showme: "I_L" is not defined/
    );
  });

  it('lets the scene beside a circuit read its currents', () => {
    const s = lesson(`    scene plane {
      x: [0, 10]
      y: [0, 3]
      point P = (R, I_R1)
    }`).slides[0];
    expect(s.pane?.objects[0]).toMatchObject({ type: 'point' });
  });

  it('judges goals and showme against the readings before publishing', () => {
    const goal = (when: string) =>
      verifyLesson(lesson(`    goal "x" { when: ${when}, showme: { k: true } }`)).map(
        (f) => f.code
      );
    expect(goal('I_L > 1')).not.toContain('V_SHOWME_MISSES');
    expect(goal('I_L > 100')).toContain('V_SHOWME_MISSES');
  });

  it('flags a goal on a reading that is already met at the start', () => {
    const met = verifyLesson(
      lessonSchema.parse(
        compileLesson(`lesson "L" {
  slide "S" {
    scene circuit {
      x: [-1, 5]
      y: [-1, 5]
      battery B = (0, 0) -> (0, 4) { emf: 6 }
      resistor R = (0, 4) -> (0, 0) { ohm: 3 }
    }
    goal "x" { when: I_R > 1 }
  }
}`)
      )
    ).map((f) => f.code);
    expect(met).toContain('V_GOAL_MET_AT_LOAD');
  });

  it('refuses a reading in a domain beside the circuit with a clean error', () => {
    expect(() =>
      lesson(`    scene plane {
      x: [0, 10]
      y: [0, I_R1 + 1]
    }`)
    ).toThrow(/zoom with a param, not a circuit reading/);
  });

  it('allows one circuit per slide', () => {
    expect(() => lesson(SCENE)).toThrow(/one circuit/);
  });

  it('wants the circuit first when two scenes share a slide', () => {
    expect(() =>
      lessonSchema.parse(
        compileLesson(`lesson "L" {
  slide "S" {
    scene plane {
      x: [0, 10]
      y: [0, 3]
      point P = (1, I_R1)
    }
${SCENE}
  }
}`)
      )
    ).toThrow(/put the circuit first/);
  });
});
