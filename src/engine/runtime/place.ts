export type Rect = { x: number; y: number; w: number; h: number };
export type PlacedSpot = { x: number; y: number; region?: Rect };
export type Size = { w: number; h: number };
export type PlacedLabel = {
  box: Rect;
  anchor: 'start' | 'center' | 'end';
  scale?: number;
  leader?: [number, number, number, number];
};

const MARGIN = 6;
const GAP = 4;
const LIFT = 10;
const INSET = 10;
const MIN_BOX_H = 18;
const MIN_SCALE = 0.6;

function spread(wanted: number[], sizes: number[], lo: number, hi: number): number[] {
  const order = wanted.map((_, i) => i).sort((a, b) => wanted[a] - wanted[b]);
  const at = [...wanted];
  let floor = lo;
  for (const i of order) {
    at[i] = Math.max(at[i], floor);
    floor = at[i] + sizes[i] + GAP;
  }
  let ceiling = hi;
  for (const i of [...order].reverse()) {
    at[i] = Math.max(lo, Math.min(at[i], ceiling - sizes[i]));
    ceiling = at[i] - GAP;
  }
  return at;
}

function inside(r: Rect, size: Size): PlacedLabel | null {
  const scale = Math.min(1, (r.w - 2 * GAP) / size.w);
  const boxy = r.h >= MIN_BOX_H && scale >= MIN_SCALE;
  if (!boxy && !(scale === 1 && size.h <= r.h + GAP)) return null;
  const [w, h] = [size.w * scale, size.h * scale];
  return {
    box: { x: r.x + r.w / 2 - w / 2, y: r.y + r.h / 2 - h / 2, w, h },
    anchor: 'center',
    ...(scale < 1 && { scale }),
  };
}

function rowsOutside(ids: number[], spots: PlacedSpot[], sizes: Size[], frame: Size) {
  const room = frame.w - 2 * MARGIN;
  const rows: number[][] = [];
  for (const i of [...ids].sort((a, b) => spots[a].x - spots[b].x)) {
    const width = (row: number[]) => row.reduce((n, j) => n + sizes[j].w + GAP, sizes[i].w);
    const row = rows.find((r) => width(r) <= room);
    if (row) row.push(i);
    else rows.push([i]);
  }
  const out: Record<number, PlacedLabel> = {};
  let above = Math.min(...ids.map((i) => spots[i].region!.y)) - LIFT;
  let below = Math.max(...ids.map((i) => spots[i].region!.y + spots[i].region!.h)) + LIFT;
  for (const row of rows) {
    const h = Math.max(...row.map((i) => sizes[i].h));
    const up = above - h >= MARGIN || below + h > frame.h - MARGIN;
    const y = up ? above - h : below;
    if (up) above -= h + GAP;
    else below += h + GAP;
    const xs = spread(
      row.map((i) => spots[i].x - sizes[i].w / 2),
      row.map((i) => sizes[i].w),
      MARGIN,
      frame.w - MARGIN
    );
    row.forEach((i, k) => {
      const r = spots[i].region!;
      const { w, h: ih } = sizes[i];
      const top = y + (h - ih) / 2;
      out[i] = {
        box: { x: xs[k], y: top, w, h: ih },
        anchor: 'center',
        leader: [spots[i].x, up ? r.y : r.y + r.h, xs[k] + w / 2, top + ih / 2],
      };
    });
  }
  return out;
}

export function layoutPlaced(
  spots: PlacedSpot[],
  sizes: (Size | null)[],
  frame: Size
): (PlacedLabel | null)[] {
  const out: (PlacedLabel | null)[] = spots.map(() => null);
  const outside: number[] = [];
  spots.forEach((spot, i) => {
    const size = sizes[i];
    if (!size || !spot.region) return;
    out[i] = inside(spot.region, size);
    if (!out[i]) outside.push(i);
  });
  if (outside.length) Object.assign(out, rowsOutside(outside, spots, sizes as Size[], frame));

  const points = spots.flatMap((s, i) => (sizes[i] && !s.region ? [i] : []));
  for (const side of ['left', 'right'] as const) {
    const ids = points.filter((i) => spots[i].x < frame.w / 2 === (side === 'left'));
    const covers = (i: number) =>
      side === 'left'
        ? MARGIN + sizes[i]!.w + GAP > spots[i].x
        : frame.w - MARGIN - sizes[i]!.w - GAP < spots[i].x;
    const wanted = ids.map((i) => {
      const { h } = sizes[i]!;
      const { y } = spots[i];
      if (!covers(i)) return y - h / 2;
      return y - LIFT - h >= MARGIN ? y - LIFT - h : y + LIFT;
    });
    const tops = spread(
      wanted,
      ids.map((i) => sizes[i]!.h),
      MARGIN,
      frame.h - MARGIN
    );
    ids.forEach((i, k) => {
      const { w, h } = sizes[i]!;
      const x = side === 'left' ? MARGIN : frame.w - MARGIN - w;
      const reach = side === 'left' ? MARGIN + INSET : frame.w - MARGIN - INSET;
      out[i] = {
        box: { x, y: tops[k], w, h },
        anchor: side === 'left' ? 'start' : 'end',
        leader: [spots[i].x, spots[i].y, reach, tops[k] + h / 2],
      };
    });
  }
  return out;
}
