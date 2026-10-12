import { evalNumber } from '@/engine/runtime/eval';
import { resolveColor } from '@/engine/colors';
import type { PrimProps } from '@/engine/renderers/svg/types';
import { useSceneText } from '@/engine/artex/context';
import { NOTE_STROKE, NoteText, along, at, dist, type Vec } from './note';

const RADIUS = 24;

export default function Angle({ obj, scope, cx }: PrimProps) {
  const sceneText = useSceneText();
  const point = (x: unknown, y: unknown): Vec => [
    cx.toX(evalNumber(x as never, scope)),
    cx.toY(evalNumber(y as never, scope)),
  ];
  const v = point(obj.x, obj.y);
  const a = point(obj.ax, obj.ay);
  const b = point(obj.bx, obj.by);
  if (![...v, ...a, ...b].every(Number.isFinite)) return null;
  const la = dist(a[0] - v[0], a[1] - v[1]);
  const lb = dist(b[0] - v[0], b[1] - v[1]);
  if (la < 1 || lb < 1) return null;
  const ua: Vec = [(a[0] - v[0]) / la, (a[1] - v[1]) / la];
  const ub: Vec = [(b[0] - v[0]) / lb, (b[1] - v[1]) / lb];
  const r = obj.r ?? RADIUS;
  const turn = Math.atan2(ua[0] * ub[1] - ua[1] * ub[0], ua[0] * ub[0] + ua[1] * ub[1]);
  const half = Math.atan2(ua[1], ua[0]) + turn / 2;
  const mid: Vec = [Math.cos(half), Math.sin(half)];
  const color = resolveColor(obj.color ?? 'neutral');
  const k = r * 0.6;
  const d = obj.right
    ? `M ${at(along(v, ua, k))} L ${at(along(along(v, ua, k), ub, k))} L ${at(along(v, ub, k))}`
    : `M ${at(along(v, ua, r))} A ${r} ${r} 0 0 ${turn > 0 ? 1 : 0} ${at(along(v, ub, r))}`;

  return (
    <g>
      <path
        d={d}
        fill="none"
        stroke={color}
        strokeWidth={obj.strokeWidth ?? NOTE_STROKE}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {obj.label && (
        <NoteText
          p={along(v, mid, obj.right ? k : r)}
          away={mid}
          gap={6}
          color={color}
          text={obj.label}
          scope={scope}
          show={sceneText}
        />
      )}
    </g>
  );
}
