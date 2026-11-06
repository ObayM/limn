export type LetterAnchor = { x: number; y: number; angle: number };
export type LabelAnchor = { x: number; y: number; text: string; size: number; anchor: string };

const LETTER_HALF = 9;
const PAD = 4;
const STEP = 4;
const MAX_SHIFT = 44;
const EDGE = 6;
const LATIN_EM = 0.55;
const OTHER_EM = 0.42;

function boxOf({ x, y, text, size, anchor }: LabelAnchor): [number, number, number, number] {
  let em = 0;
  for (const ch of text) em += ch.charCodeAt(0) < 0x250 ? LATIN_EM : OTHER_EM;
  const w = em * size;
  const left = anchor === 'start' ? x : anchor === 'end' ? x - w : x - w / 2;
  return [left, y - size, left + w, y + size * 0.6];
}

function hits([lx, ly]: [number, number], [l, t, r, b]: [number, number, number, number]): boolean {
  return (
    lx + LETTER_HALF + PAD > l &&
    lx - LETTER_HALF - PAD < r &&
    ly + LETTER_HALF + PAD > t &&
    ly - LETTER_HALF - PAD < b
  );
}

export function axisLetterOffsets(
  letters: LetterAnchor[],
  labels: LabelAnchor[],
  frame: { W: number; H: number }
): [number, number][] {
  const boxes = labels.map(boxOf);
  return letters.map(({ x, y, angle }) => {
    const [dx, dy] = [Math.cos(angle), Math.sin(angle)];
    const room = (px: number, py: number) =>
      px >= Math.min(x, EDGE) &&
      px <= Math.max(x, frame.W - EDGE) &&
      py >= Math.min(y, EDGE) &&
      py <= Math.max(y, frame.H - EDGE);
    const clear = (ox: number, oy: number) =>
      room(x + ox, y + oy) && !boxes.some((box) => hits([x + ox, y + oy], box));
    for (let shift = 0; shift <= MAX_SHIFT; shift += STEP) {
      if (clear(shift * dx, shift * dy)) return [shift * dx, shift * dy];
    }
    for (let shift = STEP; shift <= MAX_SHIFT; shift += STEP) {
      if (clear(-shift * dy, shift * dx)) return [-shift * dy, shift * dx];
      if (clear(shift * dy, -shift * dx)) return [shift * dy, -shift * dx];
    }
    return [0, 0];
  });
}
