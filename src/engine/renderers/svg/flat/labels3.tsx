import { evalNumber } from '@/engine/runtime/eval';
import { resolveColor } from '@/engine/colors';
import type { Prim3Props } from '@/engine/renderers/svg/types';
import { placeOf } from '@/engine/renderers/svg/primitives3/Label3';
import { spanOf } from '@/engine/renderers/svg/primitives3/Plane3';
import Name, { type Anchor } from './Name';
import { Arrow, Face } from './shapes';
import { awayFrom, centreOf } from './space';
import { sideAnchor } from './Dot';
import { INK, LINE, dots } from './skin';

const SMALL = 13;

const inPlot = (y: number, H: number) => Math.min(H - 4, Math.max(SMALL + 2, y));

export function FlatSegment3({ obj, scope, cx }: Prim3Props) {
  const ends = [
    ['x1', 'y1', 'z1'],
    ['x2', 'y2', 'z2'],
  ].map((keys) => keys.map((k) => evalNumber(obj[k], scope)));
  const k = obj.draw === undefined ? 1 : evalNumber(obj.draw, scope);
  const tip = ends[0].map((v, i) => v + (ends[1][i] - v) * Math.min(1, Math.max(0, k)));
  if (![...ends[0], ...tip].every(Number.isFinite)) return null;
  const [x1, y1] = cx.project3(...(ends[0] as [number, number, number]));
  const [x2, y2] = cx.project3(...(tip as [number, number, number]));
  const color = resolveColor(obj.color);
  const mid: [number, number] = [(x1 + x2) / 2, (y1 + y2) / 2];
  const length = Math.hypot(x2 - x1, y2 - y1);
  let n = length < 1 ? awayFrom(cx, mid) : [(y1 - y2) / length, (x2 - x1) / length];
  const [ox, oy] = centreOf(cx);
  const out = n[0] * (mid[0] - ox) + n[1] * (mid[1] - oy);
  if ((Math.abs(out) < 4 ? n[0] - n[1] : out) < 0) n = [-n[0], -n[1]];
  const gap = 10 + Math.abs(n[1]) * SMALL * 0.5;
  return (
    <>
      {obj.arrow ? (
        <Arrow from={[x1, y1]} to={[x2, y2]} color={color} style={obj.style} />
      ) : (
        <line
          x1={x1}
          y1={y1}
          x2={x2}
          y2={y2}
          stroke={color}
          strokeWidth={LINE}
          strokeLinecap="round"
          strokeDasharray={dots(obj.style)}
        />
      )}
      {obj.label && (
        <Name
          x={mid[0] + n[0] * gap}
          y={inPlot(mid[1] + n[1] * gap + 0.35 * SMALL, cx.H)}
          anchor={sideAnchor(n[0])}
          size={SMALL}
          color={color}
          text={obj.label}
          scope={scope}
        />
      )}
    </>
  );
}

export function FlatPlane3({ obj, scope, cx }: Prim3Props) {
  const read = (v: unknown[]) => v.map((e) => evalNumber(e as never, scope));
  const normal = read([obj.nx, obj.ny, obj.nz]) as [number, number, number];
  const c = read(obj.through) as [number, number, number];
  const span = [...normal, ...c].every(Number.isFinite) && spanOf(normal);
  if (!span) return null;
  const s = obj.size ?? 3;
  const points = [
    [1, 1],
    [-1, 1],
    [-1, -1],
    [1, -1],
  ].map(([a, b]): [number, number] => {
    const corner = c.map((v, i) => v + s * (a * span[0][i] + b * span[1][i]));
    const [x, y] = cx.project3(...(corner as [number, number, number]));
    return [x, y];
  });
  const [x, y] = cx.project3(...c);
  return (
    <>
      <Face o={{ kind: 'path', points }} obj={obj} faint={0.1} />
      {obj.label && (
        <Name
          x={x}
          y={y + 0.35 * SMALL}
          anchor="middle"
          size={SMALL}
          color={resolveColor(obj.color)}
          text={obj.label}
          scope={scope}
        />
      )}
    </>
  );
}

export function FlatLabel3({ obj, scope, cx }: Prim3Props) {
  if (obj.readout) return null;
  const [x, y, anchor] = placeOf(obj, scope, cx);
  if (![x, y].every(Number.isFinite)) return null;
  const plain = obj.tex ? INK : resolveColor('neutral');
  return (
    <Name
      x={x}
      y={y}
      anchor={anchor as Anchor}
      size={obj.fontSize ?? (obj.tex ? 16 : SMALL)}
      color={obj.color ? resolveColor(obj.color) : plain}
      tex={obj.tex}
      text={obj.text}
      scope={scope}
    />
  );
}
