import { describe, it, expect } from 'vitest';
import { compileLesson } from '@/engine/lang';
import { lessonSchema, slideScenes, wholeScene } from '@/engine/ir/lesson';
import { solveScene } from '@/engine/circuit/scene';
import { circuitNames } from '@/engine/circuit/parts';
import { verifyLesson } from '@/engine/verify';
import { domainOf } from '@/engine/domains';

const circuit = (battery: string, resistor: string, extra = '') => `    scene circuit {
      x: [-1, 9]
      y: [-1, 5]
${extra}      battery ${battery} = (0, 0) -> (0, 4) { emf: 12 }
      wire (0, 4) -> (8, 4)
      resistor ${resistor} = (8, 4) -> (8, 0) { ohm: 4 }
      wire (8, 0) -> (0, 0)
    }`;

const A = circuit('B1', 'R1');
const B = circuit('B2', 'R2').replace('ohm: 4', 'ohm: 6').replace('emf: 12', 'emf: 6');

const lesson = (body: string, tail = '') =>
  lessonSchema.parse(
    compileLesson(`lesson "L" {\n  slide "S" {\n    id: "s"\n${body}\n${tail}\n  }\n}`)
  );
const slide = (body: string, tail = '') => lesson(body, tail).slides[0];
const scopeOf = (s: ReturnType<typeof slide>, state = {}) => {
  const objects = slideScenes(s).flatMap((sc) => sc.objects);
  return domainOf('circuit')!.scope(objects, state);
};

describe('two circuits on one slide', () => {
  it('compiles side by side, each reading its own currents', () => {
    const s = slide(`${A}\n${B}`);
    expect(s.pane?.space.type).toBe('circuit');
    const scope = scopeOf(s);
    expect(scope.I_R1).toBe(3);
    expect(scope.I_R2).toBe(1);
    expect(scope.V_R1).toBe(12);
    expect(scope.V_R2).toBe(6);
  });

  it('keeps circuits apart even when their parts sit on the same points', () => {
    const s = slide(`${A}\n${B}`);
    const solved = solveScene(wholeScene(s)!.objects, {});
    expect(solved.circuits?.[0].I.R1).toBe(3);
    expect(solved.circuits?.[1].I.R2).toBe(1);
    expect(solved.circuits?.[0].short).toBe(false);
  });

  it('stacks them as well, with a paragraph between', () => {
    const s = slide(`${A}\n    > and now yours\n${B}`);
    expect(s.scenes).toHaveLength(1);
    expect(scopeOf(s).I_R2).toBe(1);
  });

  it('shares state by name between the two', () => {
    const s = slide(
      circuit('B1', 'R1', '      param r = 4\n').replace('ohm: 4', 'ohm: r') +
        '\n' +
        circuit('B2', 'R2').replace('ohm: 4', 'ohm: r * 2')
    );
    expect(scopeOf(s, { r: 4 }).I_R2).toBe(1.5);
    expect(scopeOf(s, { r: 2 }).I_R1).toBe(6);
    expect(scopeOf(s, { r: 2 }).I_R2).toBe(3);
  });

  it('refuses a part id used in both circuits, naming both lines', () => {
    expect(() => slide(`${A}\n${circuit('B2', 'R1')}`)).toThrow(
      /^line 17: part "R1" is already used by the circuit on line 9/
    );
  });

  it('wants every circuit before the other scenes', () => {
    const plane = `    scene plane {\n      x: [0, 10]\n      y: [0, 3]\n    }`;
    expect(() => slide(`${A}\n${plane}\n    > text\n${B}`)).toThrow(/put the circuits first/);
    expect(() => slide(`${plane}\n    > text\n${A}`)).toThrow(/put the circuits first/);
  });

  it('gives each battery its own Req and short, and no bare ones', () => {
    const s = slide(`${A}\n${B}`);
    const scope = scopeOf(s);
    expect(scope.Req_B1).toBe(4);
    expect(scope.Req_B2).toBe(6);
    expect(scope.short_B1).toBe(false);
    expect(scope.short_B2).toBe(false);
    expect('Req' in scope).toBe(false);
    expect('short' in scope).toBe(false);
    const names = circuitNames(slideScenes(s).flatMap((sc) => sc.objects));
    expect(names).toContain('Req_B2');
    expect(names).not.toContain('Req');
  });

  it('refuses bare Req or short and says to write Req_<battery id>', () => {
    const tail = (when: string) => `    goal "g" { when: ${when} }`;
    expect(() => slide(`${A}\n${B}`, tail('Req > 1'))).toThrow(/Req_<battery id>/);
    expect(() => slide(`${A}\n${B}`, tail('short'))).toThrow(/short_<battery id>/);
    expect(() => slide(`${A}\n${B}`, tail('Req_B1 > 1'))).not.toThrow();
    expect(() =>
      slide(`${A}\n${B.replace('wire (0, 4)', 'label at (4, 2) = "${Req}"\n      wire (0, 4)')}`)
    ).toThrow(/Req_<battery id>/);
  });

  it('lets a plane after both circuits read both', () => {
    const plane = `    scene plane {
      x: [0, 10]
      y: [0, 10]
      point P = (I_R1, I_R2)
      point Q = (Req_B1, Req_B2)
    }`;
    const s = slide(`${A}\n${B}\n    > text\n${plane}`);
    const objects = s.scenes![0].objects;
    expect(objects.map((o) => o.id)).toEqual(['P', 'Q']);
  });

  it('checks a reading: against the merged scope', () => {
    const ok = lesson(
      `${A}\n${B}`,
      `    numeric {
      ask "How much current does the second battery drive?"
      reading: I_R2
      answer: 1
    }`
    );
    expect(verifyLesson(ok).map((f) => f.code)).not.toContain('V_CIRCUIT_VALUE');
    const wrong = lesson(
      `${A}\n${B}`,
      `    numeric {
      ask "How much current does the second battery drive?"
      reading: I_R2
      answer: 3
    }`
    );
    expect(verifyLesson(wrong).map((f) => f.code)).toContain('V_CIRCUIT_VALUE');
  });

  it('leaves a one-circuit slide as it was, with Req_ as an alias for Req', () => {
    const s = slide(A);
    expect(s.scene!.objects.some((o) => o.type === 'part' && 'circuit' in o)).toBe(false);
    expect(s.scenes).toBeUndefined();
    const scope = scopeOf(s);
    expect(scope.Req).toBe(4);
    expect(scope.Req_B1).toBe(4);
    expect(scope.short).toBe(false);
    expect(scope.short_B1).toBe(false);
  });
});
