import type { SceneIR, Scope } from '@/engine/ir/types';
import { evalNumber } from './eval';

export type Draggable = {
  axis?: 'x' | 'y' | 'xy';
  bind: string;
  bindY?: string;
  snap?: number | [number, number] | 'grid';
  along?: { ref: string };
};

// pure so drag math is unit-testable without pointer events or the DOM. takes
// the click point in data coords and returns the state patch to apply.
export function applyDrag(
  draggable: Draggable,
  dataX: number,
  dataY: number,
  ir: SceneIR,
  scope: Scope
): Record<string, number> {
  if (draggable.along)
    return applyAlongDrag(draggable.along, draggable.bind, dataX, dataY, ir, scope);

  const [snapX, snapY] = snapSteps(draggable.snap);
  const x = snapX ? snapRound(dataX, snapX) : dataX;
  const y = snapY ? snapRound(dataY, snapY) : dataY;

  const out: Record<string, number> = {};
  if (draggable.axis === 'x' || draggable.axis === 'xy') out[draggable.bind] = x;
  if (draggable.axis === 'y') out[draggable.bind] = y;
  if (draggable.axis === 'xy' && draggable.bindY) out[draggable.bindY] = y;
  return out;
}

export type Drag3 = {
  axis: 'x' | 'y' | 'z' | 'xy' | 'xz' | 'yz';
  bind: string;
  bind2?: string;
  snap?: number | [number, number] | 'grid';
};

type Vec3 = [number, number, number];
type Project3 = (x: number, y: number, z: number) => Vec3;

const UNIT: Record<string, Vec3> = { x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] };
const EDGE_ON = 0.1;

export function worldDelta3(
  project3: Project3,
  at: Vec3,
  axis: string,
  move: [number, number]
): number[] | null {
  const [ox, oy] = project3(...at);
  const image = (k: string): [number, number] => {
    const [px, py] = project3(at[0] + UNIT[k][0], at[1] + UNIT[k][1], at[2] + UNIT[k][2]);
    return [px - ox, py - oy];
  };
  const scale2 = ['x', 'y', 'z'].reduce((sum, k) => sum + Math.hypot(...image(k)) ** 2, 0) / 2;
  const [a, b] = [...axis].map(image);
  if (!b) {
    const len2 = a[0] * a[0] + a[1] * a[1];
    if (len2 < EDGE_ON * EDGE_ON * scale2) return null;
    return [(move[0] * a[0] + move[1] * a[1]) / len2];
  }
  const det = a[0] * b[1] - a[1] * b[0];
  if (Math.abs(det) < EDGE_ON * scale2) return null;
  return [(move[0] * b[1] - move[1] * b[0]) / det, (a[0] * move[1] - a[1] * move[0]) / det];
}

export function applyDrag3(
  drag: Drag3,
  start: Record<string, number>,
  delta: number[]
): Record<string, number> {
  const steps = snapSteps(drag.snap);
  const out: Record<string, number> = {};
  [drag.bind, drag.bind2].forEach((key, i) => {
    if (!key || delta[i] == null) return;
    const v = (start[key] ?? 0) + delta[i];
    out[key] = steps[i] ? snapRound(v, steps[i]) : v;
  });
  return out;
}

export function snapRound(v: number, step: number): number {
  const decimals = Math.min(12, Math.max(0, -Math.floor(Math.log10(step)) + 3));
  return Number((Math.round(v / step) * step).toFixed(decimals));
}

function snapSteps(snap: Draggable['snap']): [number | null, number | null] {
  if (snap == null) return [null, null];
  if (snap === 'grid') return [1, 1];
  if (Array.isArray(snap)) return [snap[0], snap[1]];
  return [snap, snap];
}

// angle-drag on a circle, or 0..1 projection onto a segment. no inverse curve
// projection needed — the dragged point's own position is already an
// expression of this param, so we just need the param, not the point.
function applyAlongDrag(
  along: { ref: string },
  bind: string,
  dataX: number,
  dataY: number,
  ir: SceneIR,
  scope: Scope
): Record<string, number> {
  const ref = ir.objects.find((o) => o.id === along.ref);
  if (!ref) return {};

  if (ref.type === 'circle') {
    const cx = evalNumber(ref.x, scope);
    const cy = evalNumber(ref.y, scope);
    return { [bind]: Math.atan2(dataY - cy, dataX - cx) };
  }

  if (ref.type === 'line' && ref.x1 != null && ref.y1 != null && ref.x2 != null && ref.y2 != null) {
    const x1 = evalNumber(ref.x1, scope);
    const y1 = evalNumber(ref.y1, scope);
    const x2 = evalNumber(ref.x2, scope);
    const y2 = evalNumber(ref.y2, scope);
    const dx = x2 - x1;
    const dy = y2 - y1;
    const len2 = dx * dx + dy * dy;
    const t = len2 === 0 ? 0 : ((dataX - x1) * dx + (dataY - y1) * dy) / len2;
    return { [bind]: Math.max(0, Math.min(1, t)) };
  }

  return {};
}
