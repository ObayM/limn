import { describe, it, expect } from 'vitest';
import type { VideoShot } from '@/engine/ir/video';
import {
  boardOf,
  finalValues,
  pressLabel,
  pressesOf,
  shotValues,
  sinceIn,
} from '@/engine/runtime/video';

const shot: VideoShot = {
  id: 's',
  title: 'S',
  scene: {
    version: 2,
    state: {
      on: { type: 'boolean', init: false },
      t: { type: 'number', init: 0 },
    },
    space: { type: 'plane', xDomain: [0, 1], yDomain: [0, 1] },
    objects: [],
    controls: [],
    timeline: [],
  } as unknown as VideoShot['scene'],
  screens: [
    {
      title: 'one',
      items: [
        { kind: 'line', size: 'big', parts: ['a', 'b'] },
        { kind: 'set', values: { on: true } },
        { kind: 'pause', seconds: 5 },
        { kind: 'line', size: 'text', parts: ['c'] },
      ],
    },
    {
      title: 'two',
      items: [{ kind: 'animate', to: { t: 10 }, dur: 2000, ease: 'linear' }],
    },
  ],
};

const times: Record<string, number> = {
  '0,0': 0,
  '0,1': 1,
  '0,2': 2,
  '0,3': 3,
  '0,4': 4,
  '1,0': 10,
  '1,1': 11,
};
const at = (screen: number, beat: number) => times[`${screen},${beat}`];
const on = { k: 'id' as const, name: 'on' };

describe('video presses', () => {
  it('gives every part of a line its own press', () => {
    expect(pressesOf(shot.screens[0])).toEqual([
      { item: 0, part: 0 },
      { item: 0, part: 1 },
      { item: 1, part: 0 },
      { item: 2, part: 0 },
      { item: 3, part: 0 },
    ]);
    expect(pressesOf(shot.screens[0]).map((p) => pressLabel(shot.screens[0], p))).toEqual([
      'a',
      'b',
      'set on = true',
      'timer, 5 s of silence',
      'c',
    ]);
  });

  it('folds sets in order and stamps when each happened', () => {
    expect(shotValues(shot, 0, 2, at, 20).values).toEqual({ on: false, t: 0 });
    const { values, history } = shotValues(shot, 0, 3, at, 20);
    expect(values).toEqual({ on: true, t: 0 });
    expect(sinceIn(history, on)).toBe(3);
  });

  it('tweens an animate from its press, on the clock', () => {
    expect(shotValues(shot, 1, 1, at, 11).values.t).toBe(0);
    expect(shotValues(shot, 1, 1, at, 12).values.t).toBe(5);
    expect(shotValues(shot, 1, 1, at, 99).values.t).toBe(10);
    expect(finalValues(shot)).toEqual({ on: true, t: 10 });
  });

  it('shows the parts pressed so far and the timer only while it is the last press', () => {
    expect(boardOf(shot.screens[0], 1).lines).toEqual([
      { size: 'big', parts: ['a', 'b'], shown: 1 },
      { size: 'text', parts: ['c'], shown: 0 },
    ]);
    expect(boardOf(shot.screens[0], 4).pause).toEqual({ seconds: 5, press: 4 });
    expect(boardOf(shot.screens[0], 5).pause).toBeUndefined();
    expect(boardOf(shot.screens[0], 5).lines[1].shown).toBe(1);
  });

  it('forgets when a condition last became true once it turns false', () => {
    const history = [
      { t: 0, values: { on: false } },
      { t: 1, values: { on: true } },
      { t: 2, values: { on: true } },
      { t: 3, values: { on: false } },
    ];
    expect(sinceIn(history, on)).toBeUndefined();
    expect(sinceIn(history.slice(0, 3), on)).toBe(1);
  });
});
