export const TUBE_COLOURS = [
  'colourless',
  'white',
  'milky',
  'paleyellow',
  'yellow',
  'orange',
  'green',
  'palegreen',
  'yellowbrown',
  'reddishbrown',
  'brown',
  'black',
  'violet',
  'purple',
  'blue',
  'pink',
] as const;
export type TubeColour = (typeof TUBE_COLOURS)[number];

export const TUBE_PIECES = [
  'glass',
  'liquid',
  'solid',
  'vapour',
  'ring',
  'strip',
  'flame',
  'delivery',
  'dropper',
] as const;
export type TubePiece = (typeof TUBE_PIECES)[number];

export const TUBE_PARTS = ['liquid', 'solid', 'vapour', 'ring', 'strip'] as const;

export const isTubeColour = (name: string): name is TubeColour =>
  (TUBE_COLOURS as readonly string[]).includes(name);

const PALE = new Set<string>(['white', 'milky', 'colourless', 'paleyellow', 'palegreen']);

export const isPale = (name: string): boolean => PALE.has(name);

export const colourVar = (name: string): string => `var(--obs-${name})`;

export const DEFAULT_SIZE = 4;
export const DEFAULT_LEVEL = 0.6;

const WIDTH = 0.34;
const WALL = 0.025;
const LIP = 0.035;
const FULL = 0.82;
const RING_HALF = 0.022;
const SETTLED = 0.16;
const STRIP_W = 0.05;
const STRIP_REACH = 0.3;
const STRIP_OUT = 0.1;
const RISE = 0.34;
const STOPPER_H = 0.07;
const DROPPER_TIP = 0.1;
const DROPPER_LEN = 0.42;

const clamp01 = (v: number) => (Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 0);
const round = (v: number) => Math.round(v * 1e6) / 1e6;

export interface TubeBox {
  x0: number;
  x1: number;
  y0: number;
  y1: number;
}

// every length is in scene units, measured from the middle of the tube's bottom edge, y up
export function tubeGeometry(size: number) {
  const outer = (WIDTH * size) / 2;
  const wall = WALL * size;
  const inner = outer - wall;
  const lip = LIP * size;
  const surface = (level: number) => wall + clamp01(level) * (FULL * size - wall);
  return {
    size,
    outer,
    inner,
    wall,
    lip,
    floor: wall,
    mouth: size,
    surface,
    settled: SETTLED * size,
    ringHalf: RING_HALF * size,
    strip: {
      half: (STRIP_W * size) / 2,
      top: size * (1 + STRIP_OUT),
      reach: STRIP_REACH * size,
    },
    stopperTop: size * (1 + STOPPER_H),
    stopperHalf: outer * 0.8,
    rise: size * (1 + RISE),
    dropperTip: size * (1 + DROPPER_TIP),
    dropperTop: size * (1 + DROPPER_TIP + DROPPER_LEN),
    flameDepth: 0.31 * size,
  };
}

export type TubeGeometry = ReturnType<typeof tubeGeometry>;

export function stripBottom(g: TubeGeometry, level: number | null): number {
  const hang = g.mouth - g.strip.reach;
  return level === null ? hang : Math.max(hang, g.surface(level) + 0.06 * g.size);
}

// where the whole tube, and each part of it, can be tapped, for a hotspot to point at
export function tubeBoxes(
  size: number,
  has: { liquid: boolean; solid: boolean; vapour: boolean; ring: boolean; strip: boolean },
  level: number | null
): Record<'tube' | (typeof TUBE_PARTS)[number], TubeBox | null> {
  const g = tubeGeometry(size);
  const side = g.outer + g.lip;
  const top = level === null ? g.surface(1) : g.surface(level);
  const mid = (g.floor + top) / 2;
  const box = (y0: number, y1: number, half = g.inner): TubeBox => ({
    x0: round(-half),
    x1: round(half),
    y0: round(y0),
    y1: round(y1),
  });
  return {
    tube: box(0, g.mouth, side),
    liquid: has.liquid ? box(g.floor, top) : null,
    solid: has.solid ? box(g.floor, g.floor + g.settled * 1.6) : null,
    vapour: has.vapour ? box(top, g.mouth) : null,
    ring: has.ring ? box(mid - g.ringHalf, mid + g.ringHalf) : null,
    strip: has.strip ? box(stripBottom(g, level), g.strip.top, g.strip.half) : null,
  };
}

// a few dozen fixed points in the unit square, so a cloud of precipitate looks the same on every render
export function speckles(count: number): { u: number; v: number; r: number }[] {
  const out: { u: number; v: number; r: number }[] = [];
  for (let i = 1; i <= count; i++) {
    out.push({
      u: round((i * 0.6180339887) % 1),
      v: round((i * 0.7548776662 + 0.21) % 1),
      r: round(0.55 + ((i * 0.3247179572) % 1) * 0.9),
    });
  }
  return out;
}

export const BUBBLES: { u: number; from: number; r: number; delay: number }[] = [
  { u: -0.55, from: 0.1, r: 0.9, delay: 0 },
  { u: 0.1, from: 0.5, r: 1.2, delay: 0.35 },
  { u: 0.55, from: 0.25, r: 0.8, delay: 0.7 },
  { u: -0.15, from: 0.75, r: 1, delay: 1.05 },
  { u: 0.35, from: 0.6, r: 1.1, delay: 0.2 },
  { u: -0.4, from: 0.35, r: 0.7, delay: 0.9 },
];
