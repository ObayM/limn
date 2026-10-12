import { describe, it, expect } from 'vitest';
import { compile } from '@/engine/lang';

const scene = (body: string) => `scene plane {\n  x: [-4, 8]\n  y: [-3, 3]\n${body}\n}`;

describe('state named after a built-in constant', () => {
  it.each([
    ['param E = 5 { range: [0, 10] }', /"E" is the built-in constant 2\.718/],
    ['param PI = 3', /"PI" is the built-in constant 3\.142/],
    ['bool E = true', /"E" is the built-in constant/],
    ['choice PI = "a" { options: ["a", "b"] }', /"PI" is the built-in constant/],
  ])('refuses %s instead of silently reading the constant', (line, message) => {
    expect(() => compile(scene(`  ${line}`))).toThrow(message);
  });

  it('points at the line that declares it', () => {
    try {
      compile(scene('  param a = 1\n  param E = 5'));
      expect.unreachable();
    } catch (e) {
      expect((e as { line?: number }).line).toBe(5);
    }
  });

  it('still lets the constants be used, and nearby names declared', () => {
    const ir = compile(
      scene('  param emf = 5 { range: [0, 10] }\n  param e = 2\n  point p = (emf * E, PI + e)')
    );
    expect(Object.keys(ir.state)).toEqual(['emf', 'e']);
  });

  it('still lets a compile-time let take the name, since a let is substituted', () => {
    const ir = compile(scene('  let E = 5\n  point p = (E, 0)'));
    expect(JSON.stringify(ir.objects)).toContain('"x":5');
  });
});
