import { describe, it, expect } from 'vitest';
import { compile, compileLesson } from '@/engine/lang';
import { sceneSchema } from '@/engine/ir/schema';
import { clockNames, onlyClocksMoved, stepClocks } from '@/engine/runtime/clock';
import type { SceneIR } from '@/engine/ir/types';

const scene = (body: string) => compile(`scene plane {\n  x: [-2, 2]\n  y: [-2, 2]\n${body}\n}`);

const slide = (sceneBody: string, rest = '') =>
  compileLesson(`lesson "L" {
  slide "Spin" {
    id: "spin"
    scene plane {
      x: [-2, 2]
      y: [-2, 2]
${sceneBody}
    }
${rest}
  }
}`);

const RING = `      param speed = 1 { range: [0, 2] }
      param ph = 0 { clock: speed, wrap: 1 }
      point q = (cos(2*PI*ph), sin(2*PI*ph))
      slider speed`;

describe('param { clock: }', () => {
  it('compiles a constant rate and a wrap into the state', () => {
    const ir = scene('  param ph = 0.25 { clock: 0.5, wrap: 1 }');
    expect(ir.state.ph).toEqual({ type: 'number', init: 0.25, clock: 0.5, wrap: 1 });
    expect(sceneSchema.safeParse(ir).success).toBe(true);
  });

  it('keeps a rate that reads another param as an expression', () => {
    const ir = scene('  param speed = 2 { range: [0, 4] }\n  param ph = 0 { clock: speed / 4 }');
    expect(ir.state.ph).toEqual({
      type: 'number',
      init: 0,
      clock: {
        k: 'bin',
        op: '/',
        l: { k: 'id', name: 'speed' },
        r: { k: 'num', v: 4 },
      },
    });
  });

  it('folds a constant rate and lets one read a compile-time let', () => {
    const ir = scene('  let k = 3\n  param t = 0 { clock: k * 2 }');
    expect(ir.state.t).toEqual({ type: 'number', init: 0, clock: 6 });
  });

  it('lets a clock in one scene read a param from the next', () => {
    const ir = compileLesson(`lesson "L" {
  slide "Two" {
    id: "two"
    scene plane {
      x: [-2, 2]
      y: [-2, 2]
      alt: "a ring"
      param ph = 0 { clock: speed, wrap: 1 }
      point q = (cos(2*PI*ph), sin(2*PI*ph))
    }
    scene plane {
      x: [0, 2]
      y: [0, 2]
      alt: "the speed"
      param speed = 1 { range: [0, 2] }
      slider speed
    }
  }
}`);
    expect(ir.slides[0].scene?.state.ph).toMatchObject({
      clock: { k: 'id', name: 'speed' },
      wrap: 1,
    });
  });

  it('lets the rate read a circuit reading', () => {
    const ir = compile(`scene circuit {
  x: [-1, 9]
  y: [-1, 5]
  param ph = 0 { clock: I_R, wrap: 1 }
  battery B = (0, 0) -> (0, 4) { emf: 12 }
  wire (0, 4) -> (8, 4)
  resistor R = (8, 4) -> (8, 0) { ohm: 4 }
  wire (8, 0) -> (0, 0)
}`);
    expect(ir.state.ph).toMatchObject({ clock: { k: 'id', name: 'I_R' } });
  });

  it.each([
    ['a rate', '  param ph = 0 { clock }', /param clock: needs a value \(rate per second/],
    ['a known name in the rate', '  param ph = 0 { clock: sped }', /"sped" is not defined/],
    ['no range', '  param ph = 0 { clock: 1, range: [0, 1] }', /clock.*range:/],
    ['no step', '  param ph = 0 { clock: 1, step: 0.1 }', /clock.*step:/],
    ['no keep', '  param ph = 0 { clock: 1, keep }', /clock.*keep/],
    ['a clock for wrap', '  param ph = 0 { wrap: 1 }', /wrap: only means something with clock:/],
    ['a wrap above 0', '  param ph = 0 { clock: 1, wrap: 0 }', /wrap: has to be above 0/],
    ['a positive wrap', '  param ph = 0 { clock: 1, wrap: -2 }', /wrap: has to be above 0/],
    ['a start inside the wrap', '  param ph = 1 { clock: 1, wrap: 1 }', /starts at 1.*\[0, 1\)/],
  ])('needs %s', (_, body, message) => {
    expect(() => scene(body)).toThrow(message);
  });

  it.each([
    ['a slider', 'slider ph'],
    ['a stepper', 'stepper ph'],
    ['a drag', 'point h = (ph, 0) { drag: x -> ph }'],
    [
      'a drag along a circle',
      'circle c = (0, 0) { r: 1 }\n  point h = (1, 0) { drag: along(c) -> ph }',
    ],
    ['a button that sets it', 'button "reset" { set: { ph: 0 } }'],
    ['a button that animates it', 'button "go" { animate: { ph: 0.5 } }'],
    ['a step that animates it', 'step "go" { animate: { ph: 0.5 } }'],
  ])('refuses %s writing a clock', (_, line) => {
    expect(() => scene(`  param ph = 0 { clock: 1, wrap: 1 }\n  ${line}`)).toThrow(
      /"ph" is a clock/
    );
  });

  it('refuses a slider in another scene writing a clock', () => {
    expect(() =>
      compileLesson(`lesson "L" {
  slide "Two" {
    id: "two"
    scene plane {
      x: [-2, 2]
      y: [-2, 2]
      alt: "a ring"
      param ph = 0 { clock: 1, wrap: 1 }
    }
    scene plane {
      x: [0, 2]
      y: [0, 2]
      alt: "a strip"
      slider ph
    }
  }
}`)
    ).toThrow(/"ph" is a clock/);
  });

  it('refuses a step that waits on a clock', () => {
    expect(() =>
      scene('  param ph = 0 { clock: 1, wrap: 1 }\n  step "watch" { wait: ph > 0.5 }')
    ).toThrow(/wait:.*"ph" is a clock/);
  });

  it('compiles the ring with a speed slider, and a goal on the speed', () => {
    const ir = slide(RING, '    goal "Stop it" { when: speed == 0 }');
    expect(ir.slides[0].goals?.length).toBe(1);
  });

  it('refuses a goal that reads a clock', () => {
    expect(() =>
      slide(RING, '    goal "Wait for the top" { when: ph > 0.2 and ph < 0.3 }')
    ).toThrow(/goal.*"ph" is a clock/);
  });

  it('refuses a showme that sets a clock', () => {
    expect(() =>
      slide(
        RING,
        '    goal "Stop it" { when: speed == 0, hint: "drag it left", showme: { ph: 0.25 } }'
      )
    ).toThrow(/showme:.*"ph" is a clock/);
  });

  it('refuses a number in the text that drags a clock', () => {
    expect(() => slide(RING, '    > Set the phase to [0.5]{drag:ph}.')).toThrow(
      /\{drag:ph\}.*clock/
    );
  });

  it('shows a clock live in the text', () => {
    const ir = slide(RING, '    > The phase is ${ph}.');
    expect(ir.slides[0].live?.ph).toEqual({ k: 'id', name: 'ph' });
  });
});

const ring = (rate: unknown, wrap?: number) =>
  ({
    speed: { type: 'number', init: 1, min: 0, max: 2 },
    ph: { type: 'number', init: 0, clock: rate, ...(wrap !== undefined && { wrap }) },
  }) as SceneIR['state'];

describe('stepClocks', () => {
  it('advances a clock by dt times its rate', () => {
    expect(stepClocks(ring(0.5), { speed: 1, ph: 0.1 }, 0.2)).toEqual({ ph: 0.2 });
  });

  it('keeps growing without a wrap', () => {
    expect(stepClocks(ring(3), { speed: 1, ph: 10 }, 0.5)).toEqual({ ph: 11.5 });
  });

  it('wraps into [0, wrap)', () => {
    const next = stepClocks(ring(1, 1), { speed: 1, ph: 0.9 }, 0.3).ph;
    expect(next).toBeCloseTo(0.2, 10);
    expect(stepClocks(ring(2, 1), { speed: 1, ph: 0.5 }, 0.25).ph).toBe(0);
  });

  it('wraps a negative rate back round from 0', () => {
    expect(stepClocks(ring(-1, 1), { speed: 1, ph: 0.1 }, 0.3).ph).toBeCloseTo(0.8, 10);
  });

  it('reads the rate off another param', () => {
    const state = ring({ k: 'bin', op: '*', l: { k: 'id', name: 'speed' }, r: { k: 'num', v: 2 } });
    expect(stepClocks(state, { speed: 0.5, ph: 0 }, 0.1).ph).toBeCloseTo(0.1, 10);
    expect(stepClocks(state, { speed: 2, ph: 0 }, 0.1).ph).toBeCloseTo(0.4, 10);
  });

  it('leaves a clock alone when its rate is 0 or not a number', () => {
    const state = ring({ k: 'id', name: 'speed' }, 1);
    expect(stepClocks(state, { speed: 0, ph: 0.3 }, 0.1)).toEqual({});
    const broken = ring({
      k: 'bin',
      op: '/',
      l: { k: 'num', v: 1 },
      r: { k: 'id', name: 'speed' },
    });
    expect(stepClocks(broken, { speed: 0, ph: 0.3 }, 0.1)).toEqual({});
  });

  it('only moves clocks', () => {
    expect(clockNames(ring(1))).toEqual(['ph']);
    expect(Object.keys(stepClocks(ring(1), { speed: 1, ph: 0 }, 0.1))).toEqual(['ph']);
  });
});

describe('onlyClocksMoved', () => {
  it('is true when nothing but a clock changed', () => {
    expect(onlyClocksMoved({ speed: 1, ph: 0 }, { speed: 1, ph: 0.1 }, ['ph'])).toBe(true);
  });

  it('is false when the student moved something too', () => {
    expect(onlyClocksMoved({ speed: 1, ph: 0 }, { speed: 2, ph: 0.1 }, ['ph'])).toBe(false);
  });

  it('is false with no clocks, or with no change at all', () => {
    expect(onlyClocksMoved({ speed: 1 }, { speed: 2 }, [])).toBe(false);
    expect(onlyClocksMoved({ speed: 1, ph: 0 }, { speed: 1, ph: 0 }, ['ph'])).toBe(false);
  });
});
