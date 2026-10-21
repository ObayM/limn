import type { Scope } from '@/engine/ir/types';
import type { VideoScreen, VideoShot } from '@/engine/ir/video';
import { evalBool } from './eval';
import type { Cond } from './sceneTime';

export type EntryTime = (screen: number, beat: number) => number | undefined;

export interface Press {
  item: number;
  part: number;
}

export interface Moment {
  t: number;
  values: Scope;
}

export interface BoardLine {
  size: 'big' | 'text';
  parts: string[];
  shown: number;
}

export function pressesOf(screen: VideoScreen): Press[] {
  return screen.items.flatMap((it, item) =>
    it.kind === 'line' ? it.parts.map((_, part) => ({ item, part })) : [{ item, part: 0 }]
  );
}

const pairs = (o: Record<string, unknown>, sep: string) =>
  Object.entries(o)
    .map(([k, v]) => `${k} ${sep} ${v}`)
    .join(', ');

export function pressLabel(screen: VideoScreen, press: Press): string {
  const it = screen.items[press.item];
  switch (it.kind) {
    case 'line':
      return it.parts[press.part];
    case 'set':
      return `set ${pairs(it.values, '=')}`;
    case 'animate':
      return `animate ${pairs(it.to, 'to')}`;
    case 'pause':
      return `timer, ${it.seconds} s of silence`;
  }
}

const clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);

const EASES: Record<string, (t: number) => number> = {
  linear: (t) => t,
  easeIn: (t) => t * t,
  easeOut: (t) => 1 - (1 - t) * (1 - t),
  easeInOut: (t) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2),
};

export function initialValues(shot: VideoShot): Scope {
  const values: Scope = {};
  for (const [key, def] of Object.entries(shot.scene?.state ?? {})) values[key] = def.init;
  return values;
}

export function shotValues(
  shot: VideoShot,
  screen: number,
  beat: number,
  at: EntryTime,
  now: number
): { values: Scope; history: Moment[] } {
  let values = initialValues(shot);
  const history: Moment[] = [{ t: at(0, 0) ?? now, values }];
  for (let j = 0; j <= screen && j < shot.screens.length; j++) {
    const def = shot.screens[j];
    const presses = pressesOf(def);
    const done = j < screen ? presses.length : Math.min(beat, presses.length);
    for (let k = 0; k < done; k++) {
      const it = def.items[presses[k].item];
      const t = at(j, k + 1) ?? now;
      if (it.kind === 'set') {
        values = { ...values, ...it.values };
        history.push({ t, values });
      } else if (it.kind === 'animate') {
        const p = (EASES[it.ease] ?? EASES.easeInOut)(clamp01((now - t) / (it.dur / 1000)));
        const live = { ...values };
        const end = { ...values };
        for (const [key, to] of Object.entries(it.to)) {
          const from = typeof values[key] === 'number' ? (values[key] as number) : 0;
          live[key] = from + (to - from) * p;
          end[key] = to;
        }
        history.push({ t, values: end });
        values = live;
      }
    }
  }
  return { values, history };
}

export function finalValues(shot: VideoShot): Scope {
  const last = shot.screens.length - 1;
  return shotValues(shot, last, pressesOf(shot.screens[last]).length, () => 0, Infinity).values;
}

export function sinceIn(history: Moment[], cond: Cond): number | undefined {
  let start: number | undefined;
  for (const m of history) {
    if (evalBool(cond, m.values)) start ??= m.t;
    else start = undefined;
  }
  return start;
}

export function boardOf(
  screen: VideoScreen,
  beat: number
): { lines: BoardLine[]; pause?: { seconds: number; press: number } } {
  const presses = pressesOf(screen);
  const done = Math.min(beat, presses.length);
  const lines: BoardLine[] = [];
  const index = new Map<number, number>();
  screen.items.forEach((it, i) => {
    if (it.kind !== 'line') return;
    index.set(i, lines.length);
    lines.push({ size: it.size, parts: it.parts, shown: 0 });
  });
  for (let k = 0; k < done; k++) {
    const line = index.get(presses[k].item);
    if (line !== undefined) lines[line].shown++;
  }
  const last = done > 0 ? screen.items[presses[done - 1].item] : undefined;
  return {
    lines,
    ...(last?.kind === 'pause' && { pause: { seconds: last.seconds, press: done } }),
  };
}
