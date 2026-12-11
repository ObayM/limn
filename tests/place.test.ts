import { describe, it, expect } from 'vitest';
import { compileLesson } from '@/engine/lang';
import { lessonSchema } from '@/engine/ir/lesson';
import { wrongBranch } from '@/engine/runtime/flow';
import { exercises } from '../src/components/lesson/exercises';
import {
  chipsLeft,
  isPlaceComplete,
  isPlaced,
  pinResult,
  placeScore,
  placeWhys,
  putChip,
  takeChip,
} from '@/engine/checks/place';

const FIGURE = `    scene plane {
      x: [0, 10]
      y: [0, 8]
      aspect: equal
      axes: false
      rect fig = (0, 0) { w: 10, h: 8 }
    }`;

const FLOW = `    scene flow {
      box dna = "DNA in the nucleus"
      box b1 = ?
      box b2 = ?
      box chain = "A chain of amino acids"
      dna -> b1 { label: "transcription" }
      b1 -> b2 -> chain
    }`;

const TIMELINE = `    scene timeline {
      x: [0, 14]
      span colostrum = [0, 3]
      span transitional = [3, 10]
      span mature = [10, 14]
      event engorge = 3.5 { label: "Engorgement" }
    }`;

const lessonOf = (body: string) =>
  lessonSchema.parse(
    compileLesson(
      `lesson "L" {\n  slide "s" {\n    id: "s"\n${body}\n  }\n  slide "Back" {\n    id: "back"\n    hidden: true\n    > The shunts again.\n  }\n}`
    )
  );
const exOf = (body: string) => lessonOf(body).slides[0].exercise as any;
const place = (...lines: string[]) =>
  `    place {\n      ask "Name them."\n${lines.map((l) => `      ${l}`).join('\n')}\n    }`;
const errorOf = (body: string) => {
  try {
    lessonOf(body);
  } catch (e) {
    return (e as Error).message;
  }
  throw new Error('compiled');
};

const SHUNTS = place(
  'pin "Ductus venosus" -> (3.1, 2.4)',
  'pin "Foramen ovale" -> (5.2, 5.0)',
  'pin "Ductus arteriosus" -> (6.4, 6.3)',
  'decoy "Ductus deferens"',
  'miss "Foramen ovale" -> "Ductus arteriosus" "That one joins two vessels." -> "back" retry',
  '! "The venosus skips the liver."'
);

describe('place compile', () => {
  it('keeps pins by coordinates as plain numbers, with decoys and misses', () => {
    const ex = exOf(`${FIGURE}\n${SHUNTS}`);
    expect(ex.kind).toBe('place');
    expect(ex.pins).toEqual([
      { text: 'Ductus venosus', x: 3.1, y: 2.4 },
      { text: 'Foramen ovale', x: 5.2, y: 5 },
      { text: 'Ductus arteriosus', x: 6.4, y: 6.3 },
    ]);
    expect(ex.decoys).toEqual(['Ductus deferens']);
    expect(ex.misses).toEqual([
      {
        chip: 'Foramen ovale',
        pin: 2,
        why: 'That one joins two vessels.',
        onwrong: { slide: 'back', retry: true },
      },
    ]);
    expect(ex.explanation).toBe('The venosus skips the liver.');
  });

  it('folds expressions in a coordinate', () => {
    const ex = exOf(`${FIGURE}\n${place('pin "A" -> (1 + 1, 8 / 2)', 'pin "B" -> (7, 2)')}`);
    expect(ex.pins[0]).toEqual({ text: 'A', x: 2, y: 4 });
  });

  it('resolves empty flow boxes to their rectangles', () => {
    const ex = exOf(
      `${FLOW}\n${place('pin "mRNA carries a copy out" -> b1', 'pin "A ribosome reads it" -> b2')}`
    );
    const [b1, b2] = ex.pins;
    expect(b1.text).toBe('mRNA carries a copy out');
    expect(b1.w).toBeGreaterThan(0);
    expect(b1.h).toBeGreaterThan(0);
    expect(b2.y).toBeLessThan(b1.y);
  });

  it('resolves timeline spans and events', () => {
    const ex = exOf(
      `${TIMELINE}\n${place('pin "Colostrum" -> colostrum', 'pin "Mature milk" -> mature', 'pin "Engorgement" -> engorge')}`
    );
    expect(ex.pins[0]).toMatchObject({ x: 0, w: 3 });
    expect(ex.pins[1]).toMatchObject({ x: 10, w: 4 });
    expect(ex.pins[2].x).toBe(3.5);
    expect(ex.pins[2].w).toBeUndefined();
  });

  it('pins a flow arrow at its middle, not its tap box', () => {
    const ex = exOf(`${FLOW}\n${place('pin "Copying" -> dna_b1', 'pin "Reading" -> b2')}`);
    expect(ex.pins[0].w).toBeUndefined();
    expect(ex.pins[1].w).toBeGreaterThan(0);
  });

  it('takes a fixed point by its id', () => {
    const ex = exOf(
      `    scene plane {\n      x: [0, 10]\n      y: [0, 8]\n      point apex = (5, 7)\n      point base = (5, 1)\n    }\n${place('pin "Apex" -> apex', 'pin "Base" -> base')}`
    );
    expect(ex.pins[0]).toEqual({ text: 'Apex', x: 5, y: 7 });
  });

  it('takes the middle of a fixed line or vector', () => {
    const ex = exOf(
      `    scene plane {\n      x: [-1, 5]\n      y: [-1, 5]\n      line hyp = (3, 0) -> (0, 4)\n      vector leg = (0, 0) -> (3, 0)\n    }\n${place('pin "Hypotenuse" -> hyp', 'pin "Leg" -> leg')}`
    );
    expect(ex.pins).toEqual([
      { text: 'Hypotenuse', x: 1.5, y: 2 },
      { text: 'Leg', x: 1.5, y: 0 },
    ]);
  });

  it('says why an arc or circle cannot hold a name', () => {
    expect(
      errorOf(
        `    scene plane {\n      x: [-3, 3]\n      y: [-3, 3]\n      arc quad = (0, 0) { r: 1, from: 0, to: 90 }\n    }\n${place('pin "Arc" -> quad', 'pin "Centre" -> (0, 0)')}`
      )
    ).toMatch(/quad is an arc, which has no one spot to hold a name\. Write the spot \(x, y\)/);
  });

  it('needs a scene on the slide', () => {
    expect(errorOf(place('pin "A" -> (1, 1)', 'pin "B" -> (5, 5)'))).toMatch(
      /place puts names on the scene it belongs to, and this slide has none/
    );
  });

  it('needs an ask', () => {
    expect(errorOf(`${FIGURE}\n    place {\n      pin "A" -> (1, 1)\n      pin "B" -> (5, 5)\n    }`)).toMatch(
      /place needs an ask/
    );
  });

  it('refuses one pin as a hotspot', () => {
    expect(errorOf(`${FIGURE}\n${place('pin "A" -> (1, 1)')}`)).toMatch(/one spot is a hotspot/);
  });

  it('refuses no pins', () => {
    expect(errorOf(`${FIGURE}\n${place('decoy "A"')}`)).toMatch(/place needs pins/);
  });

  it('refuses more than 8 pins', () => {
    const pins = Array.from({ length: 9 }, (_, i) => `pin "P${i}" -> (${i + 0.5}, ${(i % 2) * 4 + 2})`);
    expect(errorOf(`${FIGURE}\n${place(...pins)}`)).toMatch(/at most 8 pins in one place, this one has 9/);
  });

  it('refuses a pin in pixels', () => {
    expect(errorOf(`${FIGURE}\n${place('pin "A" -> (340, 220)', 'pin "B" -> (5, 5)')}`)).toMatch(
      /pin "A" at \(340, 220\) is outside the scene: x runs 0 to 10, y runs 0 to 8\. Pins are scene coordinates, not pixels/
    );
  });

  it('refuses an unknown part with a did-you-mean and the parts it has', () => {
    const msg = errorOf(`${FLOW}\n${place('pin "A" -> b3', 'pin "B" -> b2')}`);
    expect(msg).toMatch(/the scene has no part "b3" — did you mean "b1"\?/);
    expect(msg).toMatch(/Its parts are .*dna.*b1.*b2.*chain/);
  });

  it('refuses a part id in quotes', () => {
    expect(errorOf(`${FLOW}\n${place('pin "A" -> "b1"', 'pin "B" -> b2')}`)).toMatch(
      /a part id is written bare, pin "A" -> b1/
    );
  });

  it('refuses a point that moves', () => {
    const msg = errorOf(
      `    scene plane {\n      x: [0, 10]\n      y: [0, 8]\n      param a = 2 { range: [0, 8] }\n      point p = (a, 2)\n    }\n${place('pin "A" -> p', 'pin "B" -> (8, 6)')}`
    );
    expect(msg).toMatch(/that point moves/);
  });

  it('refuses pins too close for a fingertip', () => {
    expect(
      errorOf(`${FIGURE}\n${place('pin "Foramen ovale" -> (5.2, 5.0)', 'pin "Ductus arteriosus" -> (5.4, 5.2)')}`)
    ).toMatch(
      /pins "Foramen ovale" and "Ductus arteriosus" are 0\.28 apart\. A fingertip needs about 1\.36 in this scene, so move them apart/
    );
  });

  it('refuses a spot inside another pin\'s part', () => {
    expect(errorOf(`${FLOW}\n${place('pin "A" -> b1', 'pin "B" -> (107, -110)')}`)).toMatch(
      /pins "A" and "B" sit on top of each other/
    );
  });

  it('refuses a decoy that is also a pin', () => {
    expect(
      errorOf(`${FIGURE}\n${place('pin "A" -> (1, 1)', 'pin "B" -> (5, 5)', 'decoy "A"')}`)
    ).toMatch(/decoy "A" is also a pin's name/);
  });

  it('refuses two decoys on one line', () => {
    expect(
      errorOf(`${FIGURE}\n${place('pin "A" -> (1, 1)', 'pin "B" -> (5, 5)', 'decoy "C", "D"')}`)
    ).toMatch(/one decoy per line/);
  });

  it('points a one-string miss at hint', () => {
    expect(
      errorOf(`${FIGURE}\n${place('pin "A" -> (1, 1)', 'pin "B" -> (5, 5)', 'miss "Look again."')}`)
    ).toMatch(/miss names the chip and the pin.*write hint "\.\.\."/);
  });

  it('refuses two pins with one name', () => {
    expect(errorOf(`${FIGURE}\n${place('pin "A" -> (1, 1)', 'pin "A" -> (5, 5)')}`)).toMatch(
      /two pins are named "A"/
    );
  });

  it('refuses a long name', () => {
    const long = 'x'.repeat(60);
    expect(errorOf(`${FIGURE}\n${place(`pin "${long}" -> (1, 1)`, 'pin "B" -> (5, 5)')}`)).toMatch(
      /is 60 characters/
    );
  });

  it('refuses a pin with no arrow', () => {
    expect(errorOf(`${FIGURE}\n${place('pin "A" (1, 1)', 'pin "B" -> (5, 5)')}`)).toMatch(
      /pin "A" needs -> before its spot/
    );
    expect(errorOf(`${FIGURE}\n${place('pin "A" at (1, 1)', 'pin "B" -> (5, 5)')}`)).toMatch(
      /pin "A" needs -> before its spot/
    );
  });

  it('refuses a pin with no name first', () => {
    expect(errorOf(`${FIGURE}\n${place('pin (1, 1) -> "A"', 'pin "B" -> (5, 5)')}`)).toMatch(
      /a pin starts with its name in quotes/
    );
  });

  it('refuses a spot that is neither a point nor a part', () => {
    expect(errorOf(`${FIGURE}\n${place('pin "A" -> 3', 'pin "B" -> (5, 5)')}`)).toMatch(
      /pin "A" needs a spot/
    );
  });

  it('refuses a miss on names it does not have', () => {
    expect(
      errorOf(`${FIGURE}\n${place('pin "Apex" -> (1, 1)', 'pin "Base" -> (5, 5)', 'miss "Apx" -> "Base" "no"')}`)
    ).toMatch(/miss "Apx": that isn't a pin or decoy name — did you mean "Apex"\?/);
    expect(
      errorOf(`${FIGURE}\n${place('pin "Apex" -> (1, 1)', 'pin "Base" -> (5, 5)', 'miss "Apex" -> "Bse" "no"')}`)
    ).toMatch(/there's no pin "Bse" — did you mean "Base"\?/);
  });

  it('refuses a miss written backwards onto a decoy', () => {
    expect(
      errorOf(`${FIGURE}\n${place('pin "Radius" -> (1, 1)', 'pin "Centre" -> (5, 5)', 'decoy "Diameter"', 'miss "Radius" -> "Diameter" "no"')}`)
    ).toMatch(/miss "Radius" -> "Diameter" is backwards: "Diameter" is a decoy and has no spot\. .*miss "Diameter" -> "Radius" "why"/);
  });

  it('refuses a miss that is the right spot', () => {
    expect(
      errorOf(`${FIGURE}\n${place('pin "A" -> (1, 1)', 'pin "B" -> (5, 5)', 'miss "A" -> "A" "no"')}`)
    ).toMatch(/is the right spot, not a mistake/);
  });

  it('names the words it takes on a stray line', () => {
    expect(
      errorOf(`${FIGURE}\n${place('pin "A" -> (1, 1)', 'pin "B" -> (5, 5)', 'target (2, 2)')}`)
    ).toMatch(/unexpected "target" in place\. Use ask, pin, decoy, miss, hint and !/);
    expect(
      errorOf(`${FIGURE}\n${place('pins "A" -> (1, 1)', 'pin "B" -> (5, 5)')}`)
    ).toMatch(/unexpected "pins" in place — did you mean "pin"\?/);
  });

  it('refuses a scene it cannot draw on', () => {
    expect(
      errorOf(
        `    scene numberline {\n      x: [0, 10]\n    }\n${place('pin "A" -> (1, 0)', 'pin "B" -> (5, 0)')}`
      )
    ).toMatch(/needs a plane scene/);
  });
});

const ex = exOf(`${FIGURE}\n${SHUNTS}`);
const slide = { exercise: ex };

describe('place runtime', () => {
  it('puts a name on a spot and moves it if it was elsewhere', () => {
    let v = putChip(ex, null, 0, 'Foramen ovale');
    expect(v).toEqual(['Foramen ovale', null, null]);
    v = putChip(ex, v, 2, 'Foramen ovale');
    expect(v).toEqual([null, null, 'Foramen ovale']);
    v = putChip(ex, v, 2, 'Ductus deferens');
    expect(v).toEqual([null, null, 'Ductus deferens']);
    expect(chipsLeft(ex, v).sort()).toEqual(
      ['Ductus arteriosus', 'Ductus venosus', 'Foramen ovale'].sort()
    );
    expect(takeChip(ex, v, 2)).toEqual([null, null, null]);
  });

  it('checks per pin, with a score and the whys of misses hit', () => {
    const v = ['Ductus venosus', 'Ductus arteriosus', 'Foramen ovale'];
    expect(isPlaceComplete(ex, v)).toBe(true);
    expect(isPlaced(ex, v)).toBe(false);
    expect([0, 1, 2].map((i) => pinResult(ex, v, i))).toEqual(['right', 'wrong', 'wrong']);
    expect(placeScore(ex, v)).toEqual({ right: 1, total: 3 });
    expect(placeWhys(ex, v)).toEqual(['That one joins two vessels.']);
    expect(pinResult(ex, [null, null, null], 0)).toBe('empty');
  });

  it('sends a miss with a detour to its slide', () => {
    const lesson = lessonOf(`${FIGURE}\n${SHUNTS}`);
    const v = ['Ductus venosus', 'Ductus arteriosus', 'Foramen ovale'];
    expect(wrongBranch(lesson.slides[0], v)).toEqual({ slideId: 'back', retry: true });
  });

  it('drives the registry', () => {
    const r = exercises.place;
    const start = r.initial(slide);
    expect(start).toEqual([null, null, null]);
    expect(r.isComplete(slide, start)).toBe(false);
    expect(r.check(slide, r.solution(slide))).toBe(true);
    expect(r.isComplete(slide, r.solution(slide))).toBe(true);
    expect(r.trace(slide, ['Ductus venosus', 'Ductus arteriosus', 'Foramen ovale'])).toEqual({
      miss: '0',
    });
  });
});
