import { evalNumber, interpolate } from '@/engine/runtime/eval';
import { px } from '@/engine/renderers/svg/coords';
import type { CoordSystem } from '@/engine/renderers/svg/types';
import type { Scope } from '@/engine/ir/types';
import { useLook } from '@/engine/look';
import Name from '@/engine/renderers/svg/flat/Name';

export type Vec = [number, number];

export const NOTE_SIZE = 14;
export const NOTE_STROKE = 1.5;

export const dist = (dx: number, dy: number) => Math.sqrt(dx * dx + dy * dy);

export function segment(obj: any, scope: Scope, cx: CoordSystem): [Vec, Vec] | null {
  const a: Vec = [cx.toX(evalNumber(obj.x1, scope)), cx.toY(evalNumber(obj.y1, scope))];
  const b: Vec = [cx.toX(evalNumber(obj.x2, scope)), cx.toY(evalNumber(obj.y2, scope))];
  return [...a, ...b].every(Number.isFinite) ? [a, b] : null;
}

export function frame(a: Vec, b: Vec, flip?: boolean) {
  const len = dist(b[0] - a[0], b[1] - a[1]);
  if (len < 1) return null;
  const u: Vec = [(b[0] - a[0]) / len, (b[1] - a[1]) / len];
  const side = flip ? -1 : 1;
  const n: Vec = [u[1] * side, -u[0] * side];
  return { len, u, n };
}

export const along = (p: Vec, d: Vec, by: number): Vec => [
  px(p[0] + d[0] * by),
  px(p[1] + d[1] * by),
];

export const at = (p: Vec) => `${px(p[0])} ${px(p[1])}`;

export function NoteText({
  p,
  away,
  gap = 8,
  size = NOTE_SIZE,
  color,
  text,
  scope,
  show,
}: {
  p: Vec;
  away: Vec;
  gap?: number;
  size?: number;
  color: string;
  text: unknown;
  scope: Scope;
  show: (s: string) => string;
}) {
  const look = useLook();
  const [x, y] = along(p, away, gap + Math.abs(away[1]) * size * 0.5);
  const anchor = away[0] > 0.35 ? 'start' : away[0] < -0.35 ? 'end' : 'middle';
  if (look)
    return (
      <Name x={x} y={y + 0.35 * size} text={text as string} {...{ scope, color, size, anchor }} />
    );
  return (
    <text
      data-label
      x={x}
      y={y}
      direction="ltr"
      style={{ unicodeBidi: 'isolate' }}
      textAnchor={anchor}
      dominantBaseline="central"
      fontSize={size}
      fontWeight={600}
      fill={color}
    >
      {show(interpolate(text as never, scope))}
    </text>
  );
}
