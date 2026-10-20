import { describe, it, expect } from 'vitest';
import {
  back,
  clamp,
  first,
  initialStudio,
  jumpTo,
  next,
  nextSlide,
  prevSlide,
  showRest,
  type StudioState,
} from '@/engine/runtime/studio';

const at = (slide: number, beat: number): StudioState => ({ slide, beat });
const COUNTS = [2, 0, 3];

describe('next', () => {
  it('reveals one more beat on the same slide', () => {
    expect(next(COUNTS, at(0, 0))).toEqual(at(0, 1));
    expect(next(COUNTS, at(0, 1))).toEqual(at(0, 2));
  });

  it('goes to the next slide, at zero, once the last beat is out', () => {
    expect(next(COUNTS, at(0, 2))).toEqual(at(1, 0));
  });

  it('walks straight through a slide with no beats', () => {
    expect(next(COUNTS, at(1, 0))).toEqual(at(2, 0));
  });

  it('stays put at the very end', () => {
    expect(next(COUNTS, at(2, 3))).toEqual(at(2, 3));
  });

  it('stays put on a setlist of one slide with no beats', () => {
    expect(next([0], at(0, 0))).toEqual(at(0, 0));
  });
});

describe('back', () => {
  it('hides one beat', () => {
    expect(back(COUNTS, at(2, 3))).toEqual(at(2, 2));
    expect(back(COUNTS, at(0, 1))).toEqual(at(0, 0));
  });

  it('goes to the previous slide fully revealed from zero', () => {
    expect(back(COUNTS, at(2, 0))).toEqual(at(1, 0));
    expect(back([2, 5], at(1, 0))).toEqual(at(0, 2));
  });

  it('stays put at the very start', () => {
    expect(back(COUNTS, at(0, 0))).toEqual(at(0, 0));
  });

  it('retraces what next walked', () => {
    const counts = [2, 3];
    let state = at(0, 1);
    const seen = [state];
    for (let i = 0; i < 6; i++) seen.push((state = next(counts, state)));
    expect(seen).toEqual([at(0, 1), at(0, 2), at(1, 0), at(1, 1), at(1, 2), at(1, 3), at(1, 3)]);
    const home = Array.from({ length: 6 }).reduce<StudioState>((st) => back(counts, st), at(1, 3));
    expect(home).toEqual(at(0, 0));
  });
});

describe('showRest', () => {
  it('reveals every beat of the slide', () => {
    expect(showRest(COUNTS, at(0, 0))).toEqual(at(0, 2));
    expect(showRest(COUNTS, at(2, 1))).toEqual(at(2, 3));
  });

  it('changes nothing when everything is already out', () => {
    expect(showRest(COUNTS, at(0, 2))).toEqual(at(0, 2));
    expect(showRest(COUNTS, at(1, 0))).toEqual(at(1, 0));
  });
});

describe('nextSlide and prevSlide', () => {
  it('enter the slide at zero', () => {
    expect(nextSlide(COUNTS, at(0, 2))).toEqual(at(1, 0));
    expect(nextSlide(COUNTS, at(0, 0))).toEqual(at(1, 0));
    expect(prevSlide(COUNTS, at(2, 3))).toEqual(at(1, 0));
    expect(prevSlide(COUNTS, at(1, 0))).toEqual(at(0, 0));
  });

  it('stop at the ends of the setlist', () => {
    expect(nextSlide(COUNTS, at(2, 1))).toEqual(at(2, 1));
    expect(prevSlide(COUNTS, at(0, 2))).toEqual(at(0, 2));
  });
});

describe('first and jumpTo', () => {
  it('first is the title of the first slide', () => {
    expect(first()).toEqual(at(0, 0));
    expect(initialStudio()).toEqual(at(0, 0));
  });

  it('jumpTo enters a slide at zero and clamps to the setlist', () => {
    expect(jumpTo(COUNTS, 2)).toEqual(at(2, 0));
    expect(jumpTo(COUNTS, 9)).toEqual(at(2, 0));
    expect(jumpTo(COUNTS, -4)).toEqual(at(0, 0));
  });
});

describe('a state the setlist has moved out from under', () => {
  it('is pulled back inside before an operation runs', () => {
    expect(clamp([1, 1], at(5, 9))).toEqual(at(1, 1));
    expect(clamp([1, 1], at(0, 4))).toEqual(at(0, 1));
    expect(clamp([1, 1], at(-2, -2))).toEqual(at(0, 0));
    expect(next([1, 1], at(5, 9))).toEqual(at(1, 1));
    expect(back([1, 1], at(5, 9))).toEqual(at(1, 0));
    expect(showRest([4, 2], at(1, 9))).toEqual(at(1, 2));
  });

  it('hands back the same state when it already fits', () => {
    const state = at(1, 0);
    expect(clamp(COUNTS, state)).toBe(state);
  });
});

describe('an empty setlist', () => {
  it('sits at the start whatever is asked', () => {
    for (const op of [next, back, showRest, nextSlide, prevSlide])
      expect(op([], at(3, 3))).toEqual(at(0, 0));
    expect(jumpTo([], 2)).toEqual(at(0, 0));
  });
});
