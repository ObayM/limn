import { describe, expect, it } from 'vitest';
import { compileAny } from '@/components/limn/compileAny';

describe('compileAny', () => {
  it('points at the line of the snippet, not of the lesson it is wrapped in', () => {
    const { error } = compileAny('numeric {\n  ask "Slope at $x = 3$?"\n  answer: 7\n  expect: 2*3\n}');
    expect(error).toMatch(/^4 \|   expect: 2\*3\n/);
    expect(error).toContain('line 4: expect: works out to 6, but the answer is 7');
  });

  it('points at the line of a bare scene fragment', () => {
    const { error } = compileAny('param t = 1\npoint p = (t, 2) { colr: red }');
    expect(error).toMatch(/^2 \| point p = \(t, 2\)/);
    expect(error).toContain('line 2: point has no "colr" property');
  });

  it('leaves a whole lesson as written', () => {
    const { error } = compileAny('lesson "L" {\n  slide "S" {\n    id: "s"\n    numeric {\n      ask "?"\n      answer: 7\n      expect: 6\n    }\n  }\n}');
    expect(error).toMatch(/^7 \|       expect: 6\n/);
  });
});
