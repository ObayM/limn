import type { KeyboardEvent, PointerEvent, ReactNode } from 'react';
import { evalNumber, interpolate } from '@/engine/runtime/eval';
import { resolveColor } from '@/engine/colors';
import { shortNum } from '@/engine/format';
import type { Prim3Props, PrimProps } from '@/engine/renderers/svg/types';
import Name, { type Anchor } from './Name';
import { clearOfAxes } from './space';
import { BLUE, CARD, DOT_RADIUS, HIT_RADIUS, INK, LINE, TOUCH } from './skin';

export function radiusOf(obj: { r?: number; draggable?: unknown }, usual: number): number {
  if (obj.draggable) return DOT_RADIUS;
  return DOT_RADIUS * Math.min(1.4, Math.max(0.6, (obj.r ?? usual) / 7));
}

type Keys = Record<string, unknown> & { onKeyDown?: (e: KeyboardEvent) => void };

export function Handle({
  x,
  y,
  keys,
  onGrab,
}: {
  x: number;
  y: number;
  keys?: Keys;
  onGrab?: (e: PointerEvent) => void;
}) {
  return (
    <g className="look-handle" onPointerDown={onGrab} {...keys}>
      <circle
        className="look-ring"
        cx={x}
        cy={y}
        r={15}
        fill="none"
        stroke={BLUE}
        strokeWidth={LINE}
      />
      <circle className="look-knob" cx={x} cy={y} r={DOT_RADIUS} fill={TOUCH} />
      <circle cx={x} cy={y} r={HIT_RADIUS} fill="transparent" />
    </g>
  );
}

export function Dot({ x, y, obj, r }: { x: number; y: number; obj: any; r: number }) {
  const color = resolveColor(obj.color);
  return (
    <circle
      cx={x}
      cy={y}
      r={obj.open ? r - LINE / 2 : r}
      fill={obj.open ? CARD : color}
      stroke={obj.open ? color : undefined}
      strokeWidth={obj.open ? LINE : undefined}
    />
  );
}

export function handleKeys(
  obj: any,
  scope: PrimProps['scope'],
  at: number[],
  now: number,
  onKeyDown?: (e: KeyboardEvent) => void
): Keys | undefined {
  if (!onKeyDown) return undefined;
  return {
    tabIndex: 0,
    role: 'slider',
    'aria-label': obj.label ? interpolate(obj.label, scope) : obj.id,
    'aria-valuetext': `(${at.map(shortNum).join(', ')})`,
    'aria-valuenow': now,
    onKeyDown,
  };
}

export function FlatPoint({ obj, scope, cx, startDrag, keyDrag }: PrimProps) {
  const at = [evalNumber(obj.x, scope), evalNumber(obj.y, scope)];
  const [x, y] = [cx.toX(at[0]), cx.toY(at[1])];
  if (![x, y].every(Number.isFinite)) return null;
  const r = radiusOf(obj, 7);
  const now = obj.draggable?.axis === 'y' ? at[1] : at[0];
  return (
    <>
      {obj.draggable && cx.axes && <Guides x={x} y={y} toX={cx.axes[0]} toY={cx.axes[1]} />}
      {obj.draggable ? (
        <Handle
          x={x}
          y={y}
          onGrab={startDrag(obj)}
          keys={handleKeys(obj, scope, at, now, keyDrag?.(obj))}
        />
      ) : (
        <Dot x={x} y={y} obj={obj} r={r} />
      )}
      {obj.label && !obj.readout && (
        <Name
          x={x + r + 6 + (obj.labelOffset?.[0] ?? 0)}
          y={y - r - 4 + (obj.labelOffset?.[1] ?? 0)}
          text={obj.label}
          scope={scope}
          color={INK}
          weight={600}
        />
      )}
    </>
  );
}

function Guides({ x, y, toX, toY }: Record<'x' | 'y' | 'toX' | 'toY', number>) {
  return (
    <path
      d={`M ${x} ${y} V ${toY} M ${x} ${y} H ${toX}`}
      className="look-guide"
      fill="none"
      strokeWidth={LINE}
      strokeLinecap="round"
      strokeDasharray="0.01 10"
      pointerEvents="none"
    />
  );
}

export const sideAnchor = (away: number): Anchor =>
  away > 0.35 ? 'start' : away < -0.35 ? 'end' : 'middle';

export function FlatPoint3({ obj, scope, cx, startDrag, keyDrag }: Prim3Props) {
  const at = [obj.x, obj.y, obj.z].map((v) => evalNumber(v, scope)) as [number, number, number];
  if (!at.every(Number.isFinite)) return null;
  const [x, y] = cx.project3(...at);
  const r = radiusOf(obj, 5);
  const legs: ReactNode[] = [
    [at, [at[0], at[1], 0]],
    [
      [at[0], at[1], 0],
      [at[0], 0, 0],
    ],
    [
      [at[0], at[1], 0],
      [0, at[1], 0],
    ],
  ].map((leg, i) => {
    const [a, b] = leg.map((p) => cx.project3(...(p as [number, number, number])));
    return <line key={i} x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} />;
  });
  const away = clearOfAxes(cx, at);
  const size = 16;
  return (
    <>
      {obj.guides && (
        <g className="look-rail" strokeWidth={1} strokeDasharray="4 4">
          {legs}
        </g>
      )}
      {obj.draggable && startDrag ? (
        <Handle
          x={x}
          y={y}
          onGrab={startDrag(obj)}
          keys={handleKeys(
            obj,
            scope,
            at,
            at['xyz'.indexOf(obj.draggable.axis[0])],
            keyDrag?.(obj)
          )}
        />
      ) : (
        <Dot x={x} y={y} obj={obj} r={r} />
      )}
      {obj.label && !obj.readout && (
        <Name
          x={x + away[0] * (r + 10) + (obj.labelOffset?.[0] ?? 0)}
          y={
            y +
            away[1] * (r + 10 + Math.abs(away[1]) * size * 0.5) +
            0.35 * size +
            (obj.labelOffset?.[1] ?? 0)
          }
          anchor={sideAnchor(away[0])}
          text={obj.label}
          scope={scope}
          color={INK}
          weight={600}
          size={size}
        />
      )}
    </>
  );
}
