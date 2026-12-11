import { describe, it, expect } from 'vitest';
import { compileLesson } from '@/engine/lang';
import { lessonSchema } from '@/engine/ir/lesson';
import { exercises } from '../src/components/lesson/exercises';
import { tracePath } from '@/engine/checks/hotspot';

const FLOW = `    scene flow {
      box ra = "Right atrium"
      box fo = "Foramen ovale"
      box la = "Left atrium"
      box lv = "Left ventricle"
      ra -> fo -> la -> lv
    }`;

const lesson = (body: string) => `lesson "L" {\n  slide "s" {\n    id: "s"\n${body}\n  }\n}`;
const slideOf = (body: string) => lessonSchema.parse(compileLesson(lesson(body))).slides[0];
const failure = (body: string) => {
  try {
    compileLesson(lesson(body));
  } catch (e) {
    return (e as Error).message;
  }
  return 'compiled';
};

const hotspot = (inner: string) => `    hotspot {\n      ask "Follow the blood."\n${inner}\n    }`;
const PATH = slideOf(
  `${FLOW}\n${hotspot('      path: [ra, fo, la, lv]\n      miss "Where does the blood go from here?"')}`
);

const centre = (i: number) => {
  const ex = PATH.exercise as any;
  const b = ex.path[i];
  return [b.x + b.w / 2, b.y + b.h / 2];
};

describe('hotspot path', () => {
  it('resolves each part to its box', () => {
    const ex = PATH.exercise!;
    if (ex.kind !== 'hotspot' || !ex.path) throw new Error('no path');
    expect(ex.path.map((p) => p.part)).toEqual(['ra', 'fo', 'la', 'lv']);
    expect(ex.path.every((p) => p.w > 0 && p.h > 0)).toBe(true);
    expect(ex).not.toHaveProperty('target');
  });

  it('takes the ids quoted too', () => {
    const ex = slideOf(`${FLOW}\n${hotspot('      path: ["ra", "fo"]')}`).exercise as any;
    expect(ex.path.map((p: { part: string }) => p.part)).toEqual(['ra', 'fo']);
  });

  it('walks the taps: a right tap moves on, a wrong one counts and keeps the rest', () => {
    const path = (PATH.exercise as any).path;
    expect(tracePath(path, [])).toEqual({ reached: 0, misses: 0, lastMissed: false, done: false });
    expect(tracePath(path, [centre(0), centre(2)])).toEqual({
      reached: 1,
      misses: 1,
      lastMissed: true,
      done: false,
    });
    expect(tracePath(path, [centre(0), centre(2), centre(1)])).toEqual({
      reached: 2,
      misses: 1,
      lastMissed: false,
      done: false,
    });
  });

  it('completes once traced, and is right only with no wrong tap', () => {
    const reg = exercises.hotspot;
    expect(reg.initial(PATH)).toEqual([]);
    const clean = [0, 1, 2, 3].map(centre);
    expect(reg.isComplete(PATH, clean.slice(0, 3))).toBe(false);
    expect(reg.isComplete(PATH, clean)).toBe(true);
    expect(reg.check(PATH, clean)).toBe(true);
    const messy = [centre(0), centre(3), ...clean.slice(1)];
    expect(reg.isComplete(PATH, messy)).toBe(true);
    expect(reg.check(PATH, messy)).toBe(false);
    expect(reg.check(PATH, reg.solution(PATH))).toBe(true);
  });
});

describe('hotspot path errors', () => {
  it('refuses a target and a path together', () => {
    expect(failure(`${FLOW}\n${hotspot('      target part ra\n      path: [ra, fo]')}`)).toMatch(
      /a hotspot has one target or a path: of parts to tap in order, not both/
    );
  });

  it('wants two parts or more', () => {
    expect(failure(`${FLOW}\n${hotspot('      path: [ra]')}`)).toMatch(
      /a path: needs two or more parts in order; for one part write target part ra/
    );
  });

  it('names the nearest part for a typo', () => {
    expect(failure(`${FLOW}\n${hotspot('      path: [ra, foo, la]')}`)).toMatch(
      /path: no part "foo" on this slide's scene to tap \(a flow box, a rect, or a ptable cell\) — did you mean "fo"\?/
    );
  });

  it('wants the scene', () => {
    expect(failure(hotspot('      path: [ra, fo]'))).toMatch(
      /path: taps parts of the slide's scene, and this slide has none/
    );
  });

  it('wants ids in a list', () => {
    expect(failure(`${FLOW}\n${hotspot('      path: ra -> fo')}`)).toMatch(
      /path: lists the part ids to tap in order, like path: \[ra, rv, lungs\]/
    );
  });
});
