import { evalNumber, interpolate } from '@/engine/runtime/eval';
import { resolveColor } from '@/engine/colors';
import { ink } from '@/engine/renderers/svg/context';
import type { Prim3Props } from '@/engine/renderers/svg/types';
import type { Scope } from '@/engine/ir/types';
import { px } from '@/engine/renderers/svg/coords';
import { NOTE_SIZE, NOTE_STROKE } from '@/engine/renderers/svg/primitives/note';
import { Tex3 } from './Label3';

type V3 = [number, number, number];

const STEP = Math.PI / 36;

const along = (p: V3, d: V3, by: number): V3 => [
  p[0] + d[0] * by,
  p[1] + d[1] * by,
  p[2] + d[2] * by,
];

export function arcFrame(obj: any, scope: Scope) {
  const read = (keys: string[]) => keys.map((k) => evalNumber(obj[k], scope)) as V3;
  const v = read(['x', 'y', 'z']);
  const a = read(['ax', 'ay', 'az']);
  const b = read(['bx', 'by', 'bz']);
  if (![...v, ...a, ...b].every(Number.isFinite)) return null;
  const la = Math.hypot(a[0] - v[0], a[1] - v[1], a[2] - v[2]);
  const lb = Math.hypot(b[0] - v[0], b[1] - v[1], b[2] - v[2]);
  if (!(la > 1e-9) || !(lb > 1e-9)) return null;
  const u = a.map((n, i) => (n - v[i]) / la) as V3;
  const w = b.map((n, i) => (n - v[i]) / lb) as V3;
  const cos = u[0] * w[0] + u[1] * w[1] + u[2] * w[2];
  const perp = w.map((n, i) => n - cos * u[i]) as V3;
  const sin = Math.hypot(...perp);
  if (!(sin > 1e-9)) return null;
  const n = perp.map((c) => c / sin) as V3;
  const r = obj.r == null ? Math.min(la, lb) / 3 : evalNumber(obj.r, scope);
  if (!(r > 0) || !Number.isFinite(r)) return null;
  const theta = Math.atan2(sin, cos);
  const at = (t: number, by: number) => along(along(v, u, by * Math.cos(t)), n, by * Math.sin(t));
  return { v, u, w, r, theta, at };
}

export default function Arc3({ obj, scope, cx }: Prim3Props) {
  const f = arcFrame(obj, scope);
  if (!f) return null;
  const k = f.r * 0.6;
  const steps = Math.max(2, Math.ceil(f.theta / STEP));
  const world: V3[] = obj.right
    ? [along(f.v, f.u, k), along(along(f.v, f.u, k), f.w, k), along(f.v, f.w, k)]
    : Array.from({ length: steps + 1 }, (_, i) => f.at((f.theta * i) / steps, f.r));
  const pts = world.map((p) => cx.project3(p[0], p[1], p[2]));
  if (!pts.every(([x, y]) => Number.isFinite(x) && Number.isFinite(y))) return null;

  const color = resolveColor(obj.color ?? 'neutral');
  const [ox, oy] = cx.project3(f.v[0], f.v[1], f.v[2]);
  const mid = f.at(f.theta / 2, obj.right ? k : f.r);
  const [mx, my] = cx.project3(mid[0], mid[1], mid[2]);
  const len = Math.hypot(mx - ox, my - oy);
  const away = len > 0.5 ? [(mx - ox) / len, (my - oy) / len] : [0, -1];
  const gap = 6 + Math.abs(away[1]) * NOTE_SIZE * 0.5;

  return (
    <g>
      <path
        d={pts.map(([x, y], i) => `${i ? 'L' : 'M'} ${x} ${y}`).join(' ')}
        fill="none"
        stroke={color}
        strokeWidth={obj.strokeWidth ?? NOTE_STROKE}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {obj.label && (
        <Tex3
          x={px(mx + away[0] * gap)}
          y={px(my + away[1] * gap + NOTE_SIZE * 0.35)}
          anchor={away[0] > 0.35 ? 'start' : away[0] < -0.35 ? 'end' : 'middle'}
          size={NOTE_SIZE}
          color={ink(obj, color)}
          tex={interpolate(obj.label, scope)}
          room={cx.W}
        />
      )}
    </g>
  );
}
