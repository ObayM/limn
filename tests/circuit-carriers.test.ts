import { describe, it, expect } from 'vitest';
import { compile } from '@/engine/lang';

const circuit = (head: string, battery = '', part = 'resistor R = (8, 4) -> (8, 0) { ohm: 4 }') =>
  `scene circuit {
  x: [-1, 9]
  y: [-1, 5]
${head}
  battery B = (0, 0) -> (0, 4) { emf: 12${battery} }
  wire (0, 4) -> (8, 4)
  ${part}
  wire (8, 0) -> (0, 0)
}`;

const CHOICE = (options: string) => `  choice view = "electrons" { options: [${options}] }`;

describe('carriers: on a circuit scene', () => {
  it('is absent from the ir unless it is asked for', () => {
    expect(compile(circuit('')).space.carriers).toBeUndefined();
  });

  it.each(['conventional', 'electrons', 'both'] as const)('takes %s', (mode) => {
    expect(compile(circuit(`  carriers: ${mode}`)).space.carriers).toBe(mode);
  });

  it('binds to a choice between them, wherever in the scene it is declared', () => {
    const ir = compile(circuit(`  carriers: view\n${CHOICE('"electrons", "both"')}`));
    expect(ir.space.carriers).toEqual({ bind: 'view' });
  });

  it.each([
    [
      'a name that is neither a mode nor a choice',
      '  carriers: electron',
      /carriers: "electron" is not conventional, electrons, both or a choice declared here — did you mean "electrons"\?/,
    ],
    [
      'a choice that offers something else',
      `  carriers: view\n${CHOICE('"electrons", "holes"')}`,
      /choice "view" offers "holes"/,
    ],
    ['a param', '  carriers: n\n  param n = 1', /"n" is not conventional/],
    ['a string', '  carriers: "electrons"', /carriers: is conventional, electrons, both/],
    ['a bare flag', '  carriers', /carriers: is conventional, electrons, both/],
  ])('refuses %s', (_name, head, message) => {
    expect(() => compile(circuit(head))).toThrow(message);
  });

  it('means nothing outside a circuit', () => {
    expect(() =>
      compile('scene plane {\n  x: [0, 4]\n  y: [0, 4]\n  carriers: electrons\n}')
    ).toThrow(/only means something in a scene circuit/);
  });
});

describe('signs on a battery', () => {
  const battery = (ir: ReturnType<typeof compile>) =>
    ir.objects.find((o) => o.type === 'part' && o.kind === 'battery');

  it('is a flag, off by default', () => {
    expect(battery(compile(circuit('')))).not.toHaveProperty('signs');
    expect(battery(compile(circuit('', ', signs')))).toMatchObject({ signs: true });
    expect(battery(compile(circuit('', ', signs: false')))).not.toHaveProperty('signs');
  });

  it('is refused on a part with no terminals to mark', () => {
    expect(() =>
      compile(circuit('', '', 'resistor R = (8, 4) -> (8, 0) { ohm: 4, signs }'))
    ).toThrow(/signs: only a battery/);
  });
});
