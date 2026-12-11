import { describe, it, expect } from 'vitest';
import { compile } from '@/engine/lang';
import { evalExpr } from '@/engine/expr';

const scene = (body: string) => compile(`scene plane {\n  x: [-3, 3]\n  y: [-3, 3]\n${body}\n}`) as any;
const obj = (out: any, id: string) => out.objects.find((o: any) => o.id === id);
const at = (out: any, step: number) => {
  const scope: Record<string, unknown> = Object.fromEntries(
    Object.entries(out.state).map(([k, d]: any) => [k, d.init])
  );
  for (const st of out.timeline.slice(0, step + 1)) Object.assign(scope, st.set);
  return scope;
};
const shown = (out: any, id: string, step: number) => {
  const v = obj(out, id).visibleIf;
  return v === undefined ? true : evalExpr(v, at(out, step) as never);
};

describe('step add:', () => {
  it('hides an object until its step, then keeps it', () => {
    const out = scene('point a = (0, 0)\npoint b = (1, 1)\nstep "one"\nstep "two" { add: [a] }\nstep "three"');
    expect([0, 1, 2].map((i) => shown(out, 'a', i))).toEqual([false, true, true]);
    expect(shown(out, 'b', 0)).toBe(true);
  });

  it('leaves what the first step adds showing from the start', () => {
    const out = scene('point a = (0, 0)\nstep "one" { add: [a] }');
    expect(obj(out, 'a').visibleIf).toBeUndefined();
  });

  it('keeps the object own show: as well', () => {
    const out = scene('bool on = false\npoint a = (0, 0) { show: on }\nstep "one"\nstep "two" { add: [a] }');
    expect(shown(out, 'a', 1)).toBe(false);
  });

  it('shows a flow arrow once both its boxes are in', () => {
    const out = compile(`scene flow {
  box a = "A"
  box b = "B"
  box c = "C"
  a -> b -> c
  step "one" { add: [a] }
  step "two" { add: [b] }
  step "three" { add: [c] }
}`) as any;
    expect([0, 1, 2].map((i) => shown(out, 'a_b_s0', i))).toEqual([false, true, true]);
    expect([0, 1, 2].map((i) => shown(out, 'b_c_s0', i))).toEqual([false, false, true]);
  });

  it('names a missing object', () => {
    expect(() => scene('point apple = (0, 0)\nstep "one"\nstep "two" { add: [appel] }')).toThrow(
      'add: no object "appel" — did you mean "apple"?'
    );
  });

  it('refuses the same object added twice', () => {
    expect(() =>
      scene('point a = (0, 0)\nstep "one"\nstep "two" { add: [a] }\nstep "three" { add: [a] }')
    ).toThrow('add: "a" is added by two steps; add it once');
  });
});
