import { drawOf, evalNumber } from '@/engine/runtime/eval';
import { resolveColor } from '@/engine/colors';
import { px } from '@/engine/renderers/svg/coords';
import type { Prim3Props, PrimProps } from '@/engine/renderers/svg/types';
import Rect from '@/engine/renderers/svg/primitives/Rect';
import Circle from '@/engine/renderers/svg/primitives/Circle';
import Polygon from '@/engine/renderers/svg/primitives/Polygon';
import Polygon3 from '@/engine/renderers/svg/primitives3/Polygon3';
import { LINE, dots, isDotted, skinOf } from './skin';
import { outlineOf, sideOf, type Outline } from './geometry';

const DRAWN = { rect: Rect, circle: Circle, polygon: Polygon };
const corner = (w: number, h: number) => Math.min(6, Math.min(w, h) * 0.16);

function Trace({
  o,
  inset = 0,
  ...paint
}: { o: Outline; inset?: number } & Record<string, unknown>) {
  if (o.kind === 'path')
    return <polygon points={o.points.map((p) => p.join(',')).join(' ')} {...paint} />;
  if (o.kind === 'ring')
    return (
      <ellipse
        cx={o.x}
        cy={o.y}
        rx={Math.max(0, o.rx - inset)}
        ry={Math.max(0, o.ry - inset)}
        {...paint}
      />
    );
  const w = Math.max(0, o.w - 2 * inset);
  const h = Math.max(0, o.h - 2 * inset);
  return <rect x={o.x + inset} y={o.y + inset} width={w} height={h} rx={corner(w, h)} {...paint} />;
}

export function Face({ o, obj, faint }: { o: Outline; obj: any; faint?: number }) {
  const { fill, fillOpacity, edge } = skinOf(obj, sideOf(o), faint);
  return (
    <>
      <Trace o={o} fill={fill} fillOpacity={fillOpacity} />
      {edge && (
        <Trace
          o={o}
          inset={fillOpacity === 1 ? LINE / 2 : 0}
          fill="none"
          stroke={edge}
          strokeWidth={LINE}
          strokeLinejoin="round"
          strokeLinecap="round"
          strokeDasharray={dots(obj.style)}
        />
      )}
    </>
  );
}

export function Shape(props: PrimProps) {
  const { obj, scope, cx } = props;
  if (drawOf(obj, scope) < 1) {
    const Drawn = DRAWN[obj.type as keyof typeof DRAWN];
    return (
      <Drawn
        {...props}
        obj={{ ...obj, strokeWidth: LINE, style: isDotted(obj.style) ? 'dots' : undefined }}
      />
    );
  }
  const o = outlineOf(obj, scope, cx);
  return o && <Face o={o} obj={obj} />;
}

export function FlatPolygon3(props: Prim3Props) {
  const { obj, scope, cx } = props;
  if (drawOf(obj, scope) < 1) return <Polygon3 {...props} obj={{ ...obj, strokeWidth: LINE }} />;
  const points = obj.points.map((p: never[]): [number, number] => {
    const [x, y] = cx.project3(...(p.map((v) => evalNumber(v, scope)) as [number, number, number]));
    return [x, y];
  });
  if (!points.flat().every(Number.isFinite)) return null;
  return <Face o={{ kind: 'path', points }} obj={obj} faint={0.08} />;
}

export function Arrow({
  from,
  to,
  color,
  style,
}: {
  from: [number, number];
  to: [number, number];
  color: string;
  style?: string;
}) {
  const [dx, dy] = [to[0] - from[0], to[1] - from[1]];
  const length = Math.hypot(dx, dy);
  if (length < 1) return null;
  const [ux, uy] = [dx / length, dy / length];
  const at = (back: number, side: number): [number, number] => [
    px(to[0] - ux * back - uy * side),
    px(to[1] - uy * back + ux * side),
  ];
  const base = LINE / 2 + Math.min(12, Math.max(0, length - LINE / 2));
  const [bx, by] = at(base, 0);
  return (
    <g stroke={color} strokeWidth={LINE} strokeLinejoin="round" strokeLinecap="round">
      <line x1={from[0]} y1={from[1]} x2={bx} y2={by} strokeDasharray={dots(style)} />
      <polygon
        points={[at(LINE / 2, 0), at(base, 6.5), at(base, -6.5)].map((p) => p.join(',')).join(' ')}
        fill={color}
      />
    </g>
  );
}

export function FlatVector({ obj, scope, cx }: PrimProps) {
  const k = drawOf(obj, scope);
  const [x1, y1, x2, y2] = ['x1', 'y1', 'x2', 'y2'].map((key) => evalNumber(obj[key], scope));
  const from: [number, number] = [cx.toX(x1), cx.toY(y1)];
  const to: [number, number] = [cx.toX(x1 + (x2 - x1) * k), cx.toY(y1 + (y2 - y1) * k)];
  if (![...from, ...to].every(Number.isFinite)) return null;
  return <Arrow from={from} to={to} color={resolveColor(obj.color)} style={obj.style} />;
}
