type Pin = { text: string; x: number; y: number; w?: number; h?: number };
type Miss = { chip: string; pin: number; why: string };
interface Placed {
  pins: readonly Pin[];
  decoys?: readonly string[];
  misses?: readonly Miss[];
}

export type PinResult = 'right' | 'wrong' | 'empty';

export const placeSlots = (ex: Placed, v: unknown): (string | null)[] =>
  ex.pins.map((_, i) => (Array.isArray(v) && typeof v[i] === 'string' ? v[i] : null));

export const placeChips = (ex: Placed): string[] => [
  ...ex.pins.map((p) => p.text),
  ...(ex.decoys ?? []),
];

export const chipsLeft = (ex: Placed, v: unknown): string[] => {
  const used = placeSlots(ex, v);
  return placeChips(ex).filter((c) => !used.includes(c));
};

export function putChip(ex: Placed, v: unknown, spot: number, chip: string): (string | null)[] {
  const next = placeSlots(ex, v).map((c) => (c === chip ? null : c));
  next[spot] = chip;
  return next;
}

export function takeChip(ex: Placed, v: unknown, spot: number): (string | null)[] {
  const next = placeSlots(ex, v);
  next[spot] = null;
  return next;
}

export const isPlaceComplete = (ex: Placed, v: unknown): boolean =>
  placeSlots(ex, v).every((c) => c !== null);

export const isPlaced = (ex: Placed, v: unknown): boolean =>
  placeSlots(ex, v).every((c, i) => c === ex.pins[i].text);

export function pinResult(ex: Placed, v: unknown, i: number): PinResult {
  const chip = placeSlots(ex, v)[i];
  if (chip === null) return 'empty';
  return chip === ex.pins[i].text ? 'right' : 'wrong';
}

export function placeScore(ex: Placed, v: unknown) {
  const right = ex.pins.filter((_, i) => pinResult(ex, v, i) === 'right').length;
  return { right, total: ex.pins.length };
}

export const missHit =
  (ex: Placed, v: unknown) =>
  (m: Miss): boolean =>
    placeSlots(ex, v)[m.pin] === m.chip;

export const placeWhys = (ex: Placed, v: unknown): string[] =>
  (ex.misses ?? []).filter(missHit(ex, v)).map((m) => m.why);

export const spotCentre = (pin: Pin): [number, number] => [
  pin.x + (pin.w ?? 0) / 2,
  pin.y + (pin.h ?? 0) / 2,
];
