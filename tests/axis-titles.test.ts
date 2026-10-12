import { describe, it, expect } from 'vitest';
import { compile, compileLesson, CompileError } from '@/engine/lang';

const scene = (x: string, y = '[0, 10]', type = 'plane') =>
  compile(`scene ${type} {\n  x: ${x}\n${type === 'numberline' ? '' : `  y: ${y}\n`}}`);

const message = (fn: () => unknown) => {
  try {
    fn();
  } catch (e) {
    if (e instanceof CompileError) return e.message;
    throw e;
  }
  throw new Error('expected a compile error');
};

describe('axis titles', () => {
  it('puts the name, unit and quantity colour on the space', () => {
    const s = scene(
      '[0, 10] { name: "t", unit: "s" }',
      '[0, 6] { name: "I", unit: "A", quantity: current }'
    );
    expect(s.space.xAxis).toEqual({ name: 't', unit: 's' });
    expect(s.space.yAxis).toEqual({ name: 'I', unit: 'A', color: 'current' });
    expect(s.space.xDomain).toEqual([0, 10]);
  });

  it('leaves a scene without titles as it was', () => {
    const s = scene('[0, 10]');
    expect('xAxis' in s.space).toBe(false);
    expect('yAxis' in s.space).toBe(false);
  });

  it('takes a lesson role as the quantity', () => {
    const l = compileLesson(`lesson "L" {
  role gap = primary
  slide "s" {
    scene plane {
      x: [0, 1] { name: "h", quantity: gap }
      y: [0, 1]
    }
  }
}`);
    expect(l.slides[0].scene!.space.xAxis).toEqual({ name: 'h', color: 'primary' });
  });

  it('works on a numberline x', () => {
    expect(scene('[0, 10] { unit: "Ω" }', '', 'numberline').space.xAxis).toEqual({ unit: 'Ω' });
  });

  it('refuses what it cannot show', () => {
    expect(message(() => scene('[0, 1] { nmae: "t" }'))).toMatch(
      /not an axis prop.*did you mean "name"/
    );
    expect(message(() => scene('[0, 1] { name: 3 }'))).toMatch(/name: needs a string/);
    expect(message(() => scene('[0, 1] { name: "t", quantity: curent }'))).toMatch(
      /quantity: takes a colour role.*did you mean "current"/
    );
    expect(message(() => scene('[0, 1] { quantity: current }'))).toMatch(
      /needs a name: or a unit:/
    );
    expect(
      message(() => compile('scene numberline {\n  x: [0, 1]\n  y: [0, 1] { name: "y" }\n}'))
    ).toMatch(/a numberline has one axis/);
    expect(
      message(() =>
        compile('scene space3 {\n  x: [0, 1] { name: "x" }\n  y: [0, 1]\n  z: [0, 1]\n}')
      )
    ).toMatch(/plane or a numberline, not a space3/);
  });
});
