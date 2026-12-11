import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, it, expect } from 'vitest';
import { compile, compileLesson } from '@/engine/lang';
import { lessonSchema } from '@/engine/ir/lesson';
import { Scene } from '@/engine';
import { MathNotationProvider } from '@/engine/artex/context';
import { FALLS } from '@/engine/lang/spec/charts';

const DATA = 'bars falls { "Jan": 9, "Feb": 7, "Mar": 5, "Apr": 3 }';
const plane = (body: string, head = '') => `scene plane {\n${head}${body}\n}`;
const ir = (body: string, head?: string) => compile(plane(body, head)) as any;
const error = (body: string, head?: string) => {
  try {
    compile(plane(body, head));
  } catch (e) {
    return (e as Error).message;
  }
  return 'compiled';
};
const lesson = (exercise: string) =>
  `lesson "L" {\n  slide "s" {\n    id: "s"\n    ${plane(DATA)}\n${exercise}\n  }\n}`;
const slideOf = (exercise: string) =>
  lessonSchema.parse(compileLesson(lesson(exercise))).slides[0] as any;

describe('bars', () => {
  it('stand at x = 1 to n, set the scene, and name their categories', () => {
    const out = compile(FALLS) as any;
    expect(out.space.xDomain).toEqual([0, 5]);
    expect(out.space.yDomain).toEqual([0, 10]);
    expect(out.space.grid).toBe(true);
    expect(out.space.xTicks).toEqual([
      { x: 1, label: 'Jan' },
      { x: 2, label: 'Feb' },
      { x: 3, label: 'Mar' },
      { x: 4, label: 'Apr' },
    ]);
    const bars = out.objects.filter((o: any) => o.group?.includes('falls'));
    expect(bars.map((b: any) => [b.id, b.x, b.y, b.w, b.h])).toEqual([
      ['falls_1', 0.7, 0, 0.6, 9],
      ['falls_2', 1.7, 0, 0.6, 7],
      ['falls_3', 2.7, 0, 0.6, 5],
      ['falls_4', 3.7, 0, 0.6, 3],
    ]);
  });

  it('hang below zero for a negative value', () => {
    const out = ir('bars change { "W1": -1.2, "W2": 0.6 }');
    expect(out.space.yDomain[0]).toBeLessThan(-1.2);
    expect(out.objects[0]).toMatchObject({ y: -1.2, h: 1.2 });
  });

  it("keep the scene's own x: and y: when the bars fit", () => {
    const out = ir(DATA, '  x: [0, 6]\n  y: [0, 12]\n');
    expect(out.space.xDomain).toEqual([0, 6]);
    expect(out.space.yDomain).toEqual([0, 12]);
  });

  it('keep a band label off the bars', () => {
    const out = ir(
      'band high { y: [8, 10], label: "high risk zone" }\nbars b { "A": 9, "B": 2, "C": 2, "D": 9.5 }'
    );
    expect(out.objects.find((o: any) => o.id === 'high_label')).toMatchObject({ anchor: 'start' });
  });

  it('take color and show', () => {
    const out = ir('bool on = true\nbars b { "A": 1, "B": 2, color: accent, show: on }');
    expect(out.objects.find((o: any) => o.id === 'b_1')).toMatchObject({ color: 'accent' });
    expect(out.objects.find((o: any) => o.id === 'b_1').visibleIf).toBeDefined();
  });

  it('say what is wrong', () => {
    expect(error(DATA, '  x: [0, 3]\n  y: [0, 10]\n')).toMatch(/cuts them off. Leave x: out/);
    expect(error(DATA, '  y: [0, 6]\n')).toMatch(/cuts it off.*leave y: out/);
    expect(error('bars { "Jan": 9 }')).toMatch(/need an id first/);
    expect(error('bars b = { "Jan": 9 }')).toMatch(/with no =/);
    expect(error('bars b { Jan: 9, Feb: 7 }')).toMatch(/goes in quotes, "Jan": 9/);
    expect(error('bars b { labels: ["Jan", "Feb"], values: [9, 7] }')).toMatch(
      /"category": value, not labels:/
    );
    expect(error('bars b { "Jan": "9", "Feb": 7 }')).toMatch(/takes a number, not a string/);
    expect(error('bars b { "Jan": 9 }')).toMatch(/two or more bars/);
    expect(error('bars b { "Jan": 9, "Jan": 7 }')).toMatch(/"Jan" twice/);
    expect(error('bars b { "A": 1, "B": 2, colour: red }')).toMatch(/did you mean "color"/);
    expect(error(`${DATA}\nbars more { "A": 1, "B": 2 }`)).toMatch(/one bars/);
    const many = Array.from({ length: 13 }, (_, i) => `"c${i}": ${i}`).join(', ');
    expect(error(`bars b { ${many} }`)).toMatch(/13 bars; 12 is the most/);
    expect(() =>
      compile('scene geometry {\n  x: [0, 5]\n  y: [0, 5]\n  bars b { "A": 1, "B": 2 }\n}')
    ).toThrow();
  });

  it('are parts for hotspot, path and place', () => {
    const tap = slideOf(
      '    hotspot {\n      ask "Which month?"\n      target part falls_4\n    }'
    );
    const { kind, x, y, w, h } = tap.exercise.target;
    expect([kind, x, y, w, h].map((v) => (typeof v === 'number' ? +v.toFixed(6) : v))).toEqual([
      'rect',
      3.7,
      0,
      0.6,
      3,
    ]);
    const path = slideOf(
      '    hotspot {\n      ask "Worst first."\n      path: [falls_1, falls_2]\n    }'
    );
    expect(path.exercise.path.map((p: any) => p.part)).toEqual(['falls_1', 'falls_2']);
    const place = slideOf(
      '    place {\n      ask "Name them."\n      pin "worst" -> falls_1\n      pin "best" -> falls_4\n    }'
    );
    expect(place.exercise.pins.map((p: any) => p.text)).toEqual(['worst', 'best']);
  });
});

describe('bars on the web', () => {
  const markup = (notation: 'latin' | 'ar') =>
    renderToStaticMarkup(
      <MathNotationProvider notation={notation}>
        <Scene ir={compile(FALLS) as any} />
      </MathNotationProvider>
    );

  it('name each bar under the axis, in place of x numbers', () => {
    const html = markup('latin');
    const under = [
      ...html.matchAll(
        /<text x="[\d.]+" y="[\d.]+" text-anchor="middle" font-size="12"[^>]*>([^<]*)</g
      ),
    ].map((m) => m[1]);
    expect(under).toEqual(['Jan', 'Feb', 'Mar', 'Apr']);
  });

  it('keep word categories latin in book notation, with arabic digits on y', () => {
    const html = markup('ar');
    expect(html).toContain('>Jan</text>');
    expect(html).toMatch(/>\u2067*٨\u2069*<\/text>/);
  });
});
