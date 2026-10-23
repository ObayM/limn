import { describe, it, expect } from 'vitest';
import { applyRoles } from '@/engine/roles';
import { compileLesson } from '@/engine/lang';

const roles = { slope: 'success' as const };

describe('applyRoles', () => {
  it('leaves an index root inside math alone', () => {
    const unknown: string[] = [];
    const out = applyRoles('$y = \\sqrt[3]{x}$ and $$\\sqrt[n]{a}$$', roles, (n) =>
      unknown.push(n)
    );
    expect(out).toBe('$y = \\sqrt[3]{x}$ and $$\\sqrt[n]{a}$$');
    expect(unknown).toEqual([]);
  });

  it('still tints a span that holds math, and a role inside tex', () => {
    expect(applyRoles('[the $m$ here]{slope}', roles, () => {})).toBe(
      '[the $m$ here]{success:slope}'
    );
    expect(applyRoles('$\\textcolor{slope}{m}$', roles, () => {})).toBe(
      '$\\textcolor{success}{m}$'
    );
  });

  it('reports an unknown name outside math', () => {
    const unknown: string[] = [];
    applyRoles('$a$ then [b]{nope}', roles, (n) => unknown.push(n));
    expect(unknown).toEqual(['nope']);
  });

  it('compiles a lesson with a role and a cube root in prose', () => {
    const lesson = compileLesson(`lesson "L" {
  role slope = success
  slide "s" {
    id: "s"
    > like $y = \\sqrt[3]{x}$ and its [slope]{slope}
  }
}`);
    expect(lesson.slides[0].body).toBeDefined();
  });
});
