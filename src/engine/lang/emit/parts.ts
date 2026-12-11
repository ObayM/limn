export type SceneObjectLike = { id: string; type: string; group?: string[]; [k: string]: unknown };
export type Box = { x: number; y: number; w: number; h: number };

const fixed = (o: SceneObjectLike, keys: string[]) => keys.every((k) => typeof o[k] === 'number');

const shown = (o: SceneObjectLike) => o.alpha !== 0 && !(o.opacity === 0 && o.strokeWidth === 0);
const named = (part: string) => (o: SceneObjectLike) => o.id === part || !!o.group?.includes(part);

export function partBox(part: string, objects: SceneObjectLike[], onlyShown = false): Box | null {
  const boxes = objects.filter(
    (o) =>
      o.type === 'rect' &&
      named(part)(o) &&
      fixed(o, ['x', 'y', 'w', 'h']) &&
      (!onlyShown || shown(o))
  ) as unknown as Box[];
  if (!boxes.length) return null;
  const x0 = Math.min(...boxes.map((b) => b.x));
  const y0 = Math.min(...boxes.map((b) => b.y));
  const x1 = Math.max(...boxes.map((b) => b.x + b.w));
  const y1 = Math.max(...boxes.map((b) => b.y + b.h));
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

const SEGMENTS = new Set(['line', 'vector']);

const middle = (o: SceneObjectLike) => ({
  x: ((o.x1 as number) + (o.x2 as number)) / 2,
  y: ((o.y1 as number) + (o.y2 as number)) / 2,
});
const fixedSegment = (o: SceneObjectLike) =>
  SEGMENTS.has(o.type) && fixed(o, ['x1', 'y1', 'x2', 'y2']);

export function partSpot(part: string, objects: SceneObjectLike[]): { x: number; y: number } | null {
  const o = objects.find((o) => o.id === part);
  if (o?.type === 'point' && fixed(o, ['x', 'y'])) return { x: o.x as number, y: o.y as number };
  if (o && fixedSegment(o)) return middle(o);
  const segment = objects.find((s) => s.group?.includes(part) && fixedSegment(s));
  return segment ? middle(segment) : null;
}

export function partNames(objects: SceneObjectLike[]): string[] {
  const names = new Set<string>();
  for (const o of objects) {
    if (o.id.startsWith('__')) continue;
    if (o.type === 'rect') {
      if (o.group?.length) o.group.forEach((g) => names.add(g));
      else names.add(o.id);
    }
    if (partSpot(o.id, [o])) names.add(o.id);
  }
  return [...names];
}
