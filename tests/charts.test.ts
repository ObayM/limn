import { describe, it, expect } from 'vitest';
import { compile, compileLesson } from '@/engine/lang';
import { CompileError } from '@/engine/lang/errors';
import { evalExpr, evalText } from '@/engine/expr';
import type { ExprIR } from '@/engine/expr';

const plane = (body: string, head = 'x: [0, 10]\n  y: [0, 10]') =>
  `scene plane {\n  ${head}\n${body}\n}`;
const ir = (body: string, head?: string) => compile(plane(body, head)) as any;
const error = (body: string, head?: string) => {
  try {
    compile(plane(body, head));
  } catch (e) {
    return (e as CompileError).message;
  }
  throw new Error('compiled');
};
const obj = (out: any, id: string) => out.objects.find((o: any) => o.id === id);
const at = (e: ExprIR | number, scope: Record<string, number>) =>
  typeof e === 'number' ? e : (evalExpr(e, scope) as number);

const CERVIX = 'plot cervix = [(0, 3), (2, 4), (4, 4.5), (6, 5)]';

describe('axis titles', () => {
  it('xlabel and ylabel name the axes', () => {
    const out = ir('', 'x: [0, 10]\n  y: [0, 10]\n  xlabel: "time (min)"\n  ylabel: "rate"');
    expect(out.space.xAxis).toEqual({ name: 'time (min)' });
    expect(out.space.yAxis).toEqual({ name: 'rate' });
  });

  it('a numberline takes xlabel only', () => {
    const out = compile('scene numberline {\n  x: [0, 10]\n  xlabel: "days"\n}') as any;
    expect(out.space.xAxis).toEqual({ name: 'days' });
    expect(() => compile('scene numberline {\n  x: [0, 10]\n  ylabel: "days"\n}')).toThrow(
      /only xlabel/
    );
  });

  it('wants the title in quotes', () => {
    expect(error('', 'x: [0, 10]\n  y: [0, 10]\n  xlabel: time')).toMatch(/in quotes/);
  });

  it('refuses two titles for one axis', () => {
    expect(error('', 'x: [0, 10] { name: "t" }\n  y: [0, 10]\n  xlabel: "time"')).toMatch(
      /two titles/
    );
  });

  it('points a title inside the axis braces to xlabel', () => {
    expect(error('', 'x: [0, 10] { label: "time" }\n  y: [0, 10]')).toMatch(/xlabel: "\.\.\."/);
  });

  it('has nothing to name in a geometry scene', () => {
    expect(() =>
      compile('scene geometry {\n  x: [0, 10]\n  y: [0, 10]\n  xlabel: "t"\n}')
    ).toThrow(/xlabel: names an axis of a scene plane/);
  });

  it('a flow says what it takes', () => {
    expect(() =>
      compile('scene flow {\n  xlabel: "t"\n  box a = "A"\n  box b = "B"\n  a -> b\n}')
    ).toThrow(/a flow takes/);
  });
});

describe('plot', () => {
  it('draws straight lines between the points, grouped under its id', () => {
    const out = ir(CERVIX);
    const lines = out.objects.filter((o: any) => o.type === 'line');
    expect(lines.map((l: any) => [l.x1, l.y1, l.x2, l.y2])).toEqual([
      [0, 3, 2, 4],
      [2, 4, 4, 4.5],
      [4, 4.5, 6, 5],
    ]);
    expect(lines.every((l: any) => l.group[0] === 'cervix' && l.color === 'primary')).toBe(true);
  });

  it('dots marks each measured point', () => {
    const out = ir(`${CERVIX} { dots }`);
    expect(out.objects.filter((o: any) => o.type === 'point')).toHaveLength(4);
    expect(ir(CERVIX).objects.some((o: any) => o.type === 'point')).toBe(false);
  });

  it('carries color, style and show to every part', () => {
    const out = ir(`bool on = true\n${CERVIX} { dots, color: neutral, style: dashed, show: on }`);
    const parts = out.objects.filter((o: any) => o.group?.includes('cervix'));
    expect(parts.every((o: any) => o.color === 'neutral' && o.visibleIf)).toBe(true);
    expect(parts.filter((o: any) => o.type === 'line').every((o: any) => o.style === 'dashed')).toBe(
      true
    );
  });

  it('writes its label at the end of the line', () => {
    const label = obj(ir(`${CERVIX} { label: "her labour" }`), 'cervix_label');
    expect(label).toMatchObject({ x: 6, anchor: 'end', text: 'her labour' });
  });

  it('takes points spread over several lines', () => {
    expect(ir('plot p = [\n  (0, 1),\n  (2, 3),\n  (4, 2)\n]').objects).toHaveLength(2);
  });

  it('can be focused by a step', () => {
    expect(() => ir(`${CERVIX}\nstep "her progress" { focus: [cervix] }`)).not.toThrow();
  });
});

describe('reading a plot as a function', () => {
  const point = (expr: string) => obj(ir(`${CERVIX}\nparam h = 0 { range: [0, 6] }\npoint p = (h, ${expr})`), 'p');

  it('follows the drawn lines', () => {
    const y = point('cervix(h)').y;
    expect(at(y, { h: 1 })).toBeCloseTo(3.5);
    expect(at(y, { h: 3 })).toBeCloseTo(4.25);
    expect(at(y, { h: 5 })).toBeCloseTo(4.75);
  });

  it('is exact at the measured points', () => {
    const y = point('cervix(h)').y;
    for (const [x, v] of [[0, 3], [2, 4], [4, 4.5], [6, 5]]) expect(at(y, { h: x })).toBe(v);
  });

  it('is exact at awkward decimals too', () => {
    const data = [[0, 36.6], [0.7, 37.2], [1.3, 38.1], [2.9, 37.9], [3.1, 0.1], [4.4, 0.3]];
    const out = ir(
      `plot temp = [${data.map(([x, y]) => `(${x}, ${y})`).join(', ')}]\nparam h = 0 { range: [0, 6] }\npoint p = (h, temp(h))`,
      'x: [0, 5]\n  y: [0, 40]'
    );
    for (const [x, v] of data) expect(at(obj(out, 'p').y, { h: x })).toBe(v);
  });

  it('holds the end values past either end', () => {
    const y = point('cervix(h)').y;
    expect(at(y, { h: -3 })).toBe(3);
    expect(at(y, { h: 9 })).toBe(5);
  });

  it('folds a constant reading to a number', () => {
    expect(point('cervix(3) + 1').y).toBe(5.25);
  });

  it('works in label text and goals', () => {
    const label = obj(
      ir(`${CERVIX}\nparam h = 2 { range: [0, 6] }\nlabel l at (1, 1) = "\${fixed(cervix(h), 1)} cm"`),
      'l'
    );
    expect(evalText(label.text, { h: 2 })).toBe('4.0 cm');
    const lesson = compileLesson(
      `lesson "L" {\n  slide "S" {\n    scene plane {\n      x: [0, 10]\n      y: [0, 10]\n      ${CERVIX}\n      param h = 0 { range: [0, 6] }\n    }\n    goal "Find 4.5 cm" { when: cervix(h) >= 4.5 }\n    > She is at \${cervix(h)} cm.\n  }\n}`
    ) as any;
    const when = lesson.slides[0].goals[0].when;
    expect(evalExpr(when, { h: 4 })).toBe(true);
    expect(evalExpr(when, { h: 3.9 })).toBe(false);
  });

  it('reads a curve the same way', () => {
    const out = ir('param a = 1 { range: [0, 3] }\ncurve f = a*x^2\npoint p = (2, f(2))\npoint q = (a, f(a + 1))');
    expect(at(obj(out, 'p').y, { a: 3 })).toBe(12);
    expect(at(obj(out, 'q').y, { a: 1 })).toBe(4);
  });

  it('lets a curve be built from a plot', () => {
    const curve = obj(ir(`${CERVIX}\ncurve twice = 2*cervix(x)`), 'twice');
    expect(at(curve.expr, { x: 3 })).toBeCloseTo(8.5);
  });

  it('wants one value', () => {
    expect(error(`${CERVIX}\npoint p = (1, cervix())`)).toMatch(/cervix\(\) takes one value/);
    expect(error(`${CERVIX}\npoint p = (1, cervix(1, 2))`)).toMatch(/got 2/);
  });

  it('says how to read a plot used as a number', () => {
    expect(error(`${CERVIX}\npoint p = (1, cervix)`)).toMatch(/cervix is a plot, not a number/);
  });

  it('is unknown before the plot is drawn', () => {
    expect(error(`point p = (1, cervix(1))\n${CERVIX}`)).toMatch(/unknown function "cervix"/);
  });

  it('refuses a reading too big to run', () => {
    const pts = Array.from({ length: 50 }, (_, i) => `(${i / 5}, ${i % 2})`).join(', ');
    expect(error(`plot zig = [${pts}]\nparam h = 0 { range: [0, 9] }\npoint p = (h, zig(h) + zig(h + 1))`)).toMatch(
      /over the 500/
    );
  });
});

describe('plot errors', () => {
  it('a formula is a curve', () => {
    expect(error('plot f = x^2')).toMatch(/A formula is a curve: curve f = /);
  });

  it('points go in round brackets', () => {
    expect(error('plot p = [0, 1, 2, 3]')).toMatch(/plot p = \[\(0, 1\), \(2, 3\)\]/);
    expect(error('plot p = [[0, 1], [2, 3]]')).toMatch(/like \(0, 1\), not \[0, 1\]/);
  });

  it('text pasted in is refused with the points written out', () => {
    expect(error('plot p = "0,1; 2,3; 4,5"')).toMatch(/not text.*\[\(0, 1\), \(2, 3\), \(4, 5\)\]/);
    expect(error('0, 1\n2, 3')).toMatch(/Measured data goes in a plot/);
  });

  it('x and y lists are written as pairs', () => {
    expect(error('plot p { x: [0, 2], y: [1, 3] }')).toMatch(/plot p = \[\(0, 1\), \(2, 3\)\]/);
  });

  it('needs = and points', () => {
    expect(error('plot p')).toMatch(/needs = and its points/);
  });

  it('x goes up', () => {
    expect(error('plot p = [(0, 1), (4, 2), (2, 3)]')).toMatch(
      /x has to go up, and \(2, 3\) comes after \(4, 2\)/
    );
  });

  it('one value for each x', () => {
    expect(error('plot p = [(0, 1), (2, 2), (2, 3)]')).toMatch(/two points at x = 2/);
  });

  it('a point is two numbers', () => {
    expect(error('plot p = [(0, 1, 2), (2, 3, 4)]')).toMatch(/\(x, y\), two numbers/);
  });

  it('needs two points and at most 60', () => {
    expect(error('plot p = [(0, 1)]')).toMatch(/at least two/);
    const pts = Array.from({ length: 61 }, (_, i) => `(${i / 10}, 1)`).join(', ');
    expect(error(`plot p = [${pts}]`)).toMatch(/at most 60 points/);
  });

  it('every point inside the window', () => {
    expect(error('plot p = [(0, 1), (12, 3)]')).toMatch(
      /plot p runs from x = 0 to 12, but the scene's x: \[0, 10\] cuts it off. Try x: \[0, 12\]/
    );
    expect(error('plot rate = [(10, 2), (20, 100)]', 'x: [0, 30]\n  y: [0, 10]')).toMatch(
      /Try y: \[0, 100\]/
    );
  });

  it('data is fixed numbers', () => {
    expect(error('param a = 1 { range: [0, 3] }\nplot p = [(0, a), (1, 2)]')).toMatch(
      /measured data.*point with drag/
    );
  });

  it('a built-in name would not read the plot', () => {
    expect(error('plot exp = [(0, 1), (1, 2)]')).toMatch(/built-in name/);
  });

  it('a reference line is named with a label beside it', () => {
    expect(error('line alert = (0, 4) -> (6, 10) { label: "alert" }')).toMatch(
      /label at \(x, y\) = "alert line"/
    );
  });

  it('a line through a spot is written from end to end', () => {
    expect(error('line alert { through: (0, 4), slope: 1 }')).toMatch(/line l = \(x1, y1\) -> \(x2, y2\)/);
  });

  it('only in a plane', () => {
    expect(() =>
      compile('scene numberline {\n  x: [0, 10]\n  plot p = [(0, 0), (1, 0)]\n}')
    ).toThrow(/needs a plane scene/);
  });

  it('an id used twice', () => {
    expect(error(`${CERVIX}\n${CERVIX}`)).toMatch(/already used/);
  });
});

describe('band', () => {
  it('a y band runs across the scene with its label at the top right', () => {
    const out = ir('band normal { y: [3, 6], label: "normal" }');
    expect(obj(out, 'normal_fill')).toMatchObject({ type: 'rect', x: 0, y: 3, w: 10, h: 3 });
    expect(obj(out, 'normal_label')).toMatchObject({ anchor: 'end', text: 'normal' });
    expect(out.objects.every((o: any) => o.group[0] === 'normal')).toBe(true);
  });

  it('an x band runs from bottom to top', () => {
    expect(obj(ir('band best { x: [3, 5] }'), 'best_fill')).toMatchObject({ x: 3, y: 0, w: 2, h: 10 });
  });

  it('is clipped to the window', () => {
    expect(obj(ir('band b { y: [8, 14] }'), 'b_fill')).toMatchObject({ y: 8, h: 2 });
  });

  it('is a hotspot part', () => {
    const lesson = compileLesson(
      'lesson "L" {\n  slide "S" { id: "s"\n    scene plane {\n      x: [0, 10]\n      y: [0, 10]\n      band normal { y: [3, 6] }\n    }\n    hotspot {\n      ask "Tap the normal range"\n      target part normal\n    }\n  }\n}'
    ) as any;
    expect(lesson.slides[0].exercise.target).toMatchObject({ kind: 'rect', y: 3, h: 3 });
  });

  it('runs one way', () => {
    expect(error('band b { y: [6, 3] }')).toMatch(/runs backwards; write y: \[3, 6\]/);
    expect(error('band b { y: [3, 3] }')).toMatch(/is empty/);
  });

  it('takes x: or y:', () => {
    expect(error('band b { label: "b" }')).toMatch(/needs y: \[from, to\]/);
    expect(error('band b { x: [1, 2], y: [1, 2] }')).toMatch(/not both/);
  });

  it('takes its range in braces', () => {
    expect(error('band b = [3, 6]')).toMatch(/band b \{ y: \[3, 6\] \}/);
  });

  it('must show in the window', () => {
    expect(error('band b { y: [20, 30] }')).toMatch(/lies outside the scene's y: \[0, 10\]/);
  });

  it('needs a fixed window', () => {
    expect(
      error('band b { y: [2, 3] }', 'param z = 5 { range: [1, 5] }\n  x: [0, z]\n  y: [0, 10]')
    ).toMatch(/zooms/);
  });
});
