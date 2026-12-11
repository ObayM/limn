import { describe, it, expect } from 'vitest';
import { compile } from '@/engine/lang';
import { CompileError } from '@/engine/lang/errors';
import { evalExpr } from '@/engine/expr';

const timeline = (body: string, head = 'x: [0, 14]\n') => `scene timeline {\n${head}${body}\n}`;
const ir = (body: string, head?: string) => compile(timeline(body, head)) as any;
const error = (body: string, head?: string) => {
  try {
    compile(timeline(body, head));
  } catch (e) {
    return (e as CompileError).message;
  }
  throw new Error('compiled');
};
const obj = (out: any, id: string) => out.objects.find((o: any) => o.id === id);

const MILK = `span colostrum = [0, 3] { label: "Colostrum" }
span transitional = [3, 10] { label: "Transitional milk" }
span mature = [10, 14] { label: "Mature milk" }
event engorge = 3.5 { label: "Engorgement" }`;

describe('scene timeline', () => {
  it('lowers to a plane with an axis, ticks, bars and events', () => {
    const out = ir(MILK, 'x: [0, 14]\nxlabel: "days after birth"\n');
    expect(out.space).toMatchObject({ type: 'plane', aspect: 'equal', axes: false });
    expect(obj(out, 'colostrum_bar')).toMatchObject({
      type: 'rect',
      x: 0,
      w: 3,
      group: ['colostrum'],
    });
    expect(obj(out, 'colostrum_label')).toMatchObject({ text: 'Colostrum', anchor: 'middle' });
    expect(obj(out, 'engorge_tick')).toMatchObject({ type: 'line', x1: 3.5, x2: 3.5 });
    expect(obj(out, '__xlabel')).toMatchObject({ text: 'days after birth' });
    const ticks = out.objects
      .filter((o: any) => /^__tick\d+_label$/.test(o.id))
      .map((o: any) => o.text);
    expect(ticks).toEqual(['0', '2', '4', '6', '8', '10', '12', '14']);
  });

  it('keeps the axis inside the scene', () => {
    const out = ir(MILK);
    const [x0, x1] = out.space.xDomain;
    expect(x0).toBeLessThan(0);
    expect(x1).toBeGreaterThan(14);
  });

  it('packs overlapping spans into lanes and lets touching ones share', () => {
    const out = ir(
      'span latent = [0, 3] { label: "Latent" }\nspan active = [3, 10] { label: "Active" }\nspan trans = [8, 10] { label: "Transition" }'
    );
    const y = (id: string) => obj(out, `${id}_bar`).y;
    expect(y('latent')).toBe(y('active'));
    expect(y('trans')).not.toBe(y('active'));
  });

  it('puts a label that does not fit above its bar', () => {
    const out = ir('span a = [0, 1] { label: "A long name for a short stretch" }');
    const bar = obj(out, 'a_bar');
    expect(obj(out, 'a_label')).toMatchObject({ anchor: 'start', x: 0 });
    expect(obj(out, 'a_label').y).toBeGreaterThan(bar.y + bar.h);
  });

  it('never runs an event tick through a label below it', () => {
    const out = ir(
      'event tiberius = -133 { label: "Tiberius Gracchus" }\nevent caesar = -44 { label: "Caesar assassinated" }\nevent actium = -31 { label: "Battle of Actium" }',
      'x: [-133, 27]\n'
    );
    const events = ['tiberius', 'caesar', 'actium'].map((id) => ({
      x: obj(out, `${id}_tick`).x1,
      top: obj(out, `${id}_tick`).y2,
      hit: obj(out, `${id}_hit`),
    }));
    for (const e of events)
      for (const o of events) {
        const box = o.hit;
        const crosses = e.x > box.x && e.x < box.x + box.w && e.top > box.y && o !== e;
        expect(crosses).toBe(false);
      }
  });

  it('draws a span with no label as an empty dashed bar', () => {
    expect(obj(ir('span a = [0, 3]'), 'a_bar').style).toBe('dashed');
  });

  describe('marker', () => {
    it('declares its param over x:, and the handle drags it', () => {
      const out = ir(`${MILK}\nmarker day = 1`);
      expect(out.state.day).toEqual({ type: 'number', init: 1, min: 0, max: 14, step: 1 });
      expect(obj(out, 'day_handle').draggable).toEqual({ axis: 'x', bind: 'day', snap: 1 });
    });

    it('keeps the handle and its value clear of a label above the top bar', () => {
      for (const day of [0, 7, 14]) {
        const out = ir(
          `span colostrum = [0, 3] { label: "Colostrum: yellow, full of antibodies" }\nspan rest = [3, 14] { label: "Later milk" }\nmarker day = ${day}`
        );
        const unit = 14 / (600 - 48);
        const handle = obj(out, 'day_handle');
        const value = obj(out, 'day_value');
        const label = obj(out, 'colostrum_label');
        expect(handle.y - 16 * unit).toBeGreaterThan(label.y + 12 * unit);
        expect(value.y - 3 * unit).toBeGreaterThan(handle.y + 16 * unit);
        expect(value.y + 10 * unit).toBeLessThan(out.space.yDomain[1]);
      }
    });

    it('lights the span under it and dims the rest', () => {
      const out = ir(`${MILK}\nmarker day = 1`);
      const on = obj(out, 'colostrum_on');
      expect(evalExpr(on.visibleIf, { day: 1 })).toBe(true);
      expect(evalExpr(on.visibleIf, { day: 5 })).toBe(false);
      expect(evalExpr(obj(out, 'mature_bar').alpha, { day: 1 })).toBeCloseTo(0.35);
      expect(evalExpr(obj(out, 'mature_bar').alpha, { day: 12 })).toBe(1);
    });

    it('snaps to whole years on a few years, tenths on a short axis', () => {
      const war = 'span war = [1914, 1918] { label: "War" }\nmarker year = 1914';
      expect(ir(war, 'x: [1914, 1920]\n').state.year.step).toBe(1);
      expect(
        ir('span dose = [0, 2] { label: "Dose" }\nmarker h = 1', 'x: [0, 3]\n').state.h.step
      ).toBe(0.1);
    });

    it('takes step:', () => {
      expect(ir(`${MILK}\nmarker day = 1 { step: 0.5 }`).state.day.step).toBe(0.5);
    });

    it('refuses other drawings', () => {
      expect(() => compile(timeline(`${MILK}\nmarker day = 1\nlabel at (1, 1) = "x"`))).toThrow(
        'a timeline draws only spans, events and a marker'
      );
    });
  });

  describe('errors an agent will make', () => {
    it('a span that runs backwards', () => {
      expect(error('span a = [3, 1]')).toContain('span a runs backwards, write [1, 3].');
    });

    it('a span off the axis', () => {
      expect(error('span mature = [10, 20]')).toContain(
        'span mature ends at 20, past the end of the timeline at 14. Widen x: or shorten it.'
      );
    });

    it('dates as strings', () => {
      expect(error('span a = ["12/1/2026", "12/5/2026"]')).toContain(
        'timeline positions are numbers on its axis. Count days, weeks or years from a start and say which in xlabel:.'
      );
    });

    it('a param for the marker as well', () => {
      expect(error(`${MILK}\nparam day = 1 { range: [0, 14] }\nmarker day = 1`)).toContain(
        'marker day declares day itself, so drop the param line.'
      );
    });

    it('y:', () => {
      expect(error(MILK, 'x: [0, 14]\ny: [0, 3]\n')).toContain(
        'a timeline sets its own height, so it takes no y:'
      );
    });

    it('events too close to label', () => {
      const crowd = Array.from(
        { length: 8 },
        (_, i) => `event e${i} = ${1919 + i * 0.5} { label: "Something happened here" }`
      ).join('\n');
      expect(error(crowd, 'x: [1900, 1950]\n')).toMatch(
        /events at 19\d\d(\.5)? and 19\d\d(\.5)? are too close to label both at this width\. Widen x: or drop one\./
      );
    });

    it('no x:', () => {
      expect(error(MILK, '')).toContain('a timeline needs x: [start, end]');
    });

    it('an event without a label', () => {
      expect(error('event birth = 0')).toContain('event birth needs label:');
    });

    it('two markers', () => {
      expect(error(`${MILK}\nmarker a = 1\nmarker b = 2`)).toContain('a timeline has one marker');
    });
  });
});
