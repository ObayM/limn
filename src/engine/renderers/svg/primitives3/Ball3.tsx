import { evalNumber } from '@/engine/runtime/eval';
import { resolveColor, SCENE_FONT, STROKE } from '@/engine/colors';
import type { Prim3Props } from '@/engine/renderers/svg/types';

const OUTLINE = 'var(--color-neutral-700)';
const MIN_LETTER = 8;

export default function Ball3({ obj, scope, cx }: Prim3Props) {
  const x = evalNumber(obj.x, scope);
  const y = evalNumber(obj.y, scope);
  const z = evalNumber(obj.z, scope);
  if (![x, y, z].every(Number.isFinite)) return null;
  const [px, py] = cx.project3(x, y, z);
  const o = cx.project3(0, 0, 0);
  const leg = (a: number[]) => (a[0] - o[0]) ** 2 + (a[1] - o[1]) ** 2;
  const scale = Math.sqrt(
    (leg(cx.project3(1, 0, 0)) + leg(cx.project3(0, 1, 0)) + leg(cx.project3(0, 0, 1))) / 2
  );
  const radius = Math.round(obj.r * scale * 100) / 100;
  if (![px, py, radius].every(Number.isFinite) || radius <= 0) return null;
  const fill = resolveColor(obj.color);
  return (
    <g>
      <circle
        cx={px}
        cy={py}
        r={radius}
        fill={fill}
        stroke={OUTLINE}
        strokeWidth={obj.strokeWidth ?? STROKE.hairline * 0.8}
      />
      {obj.text && radius >= MIN_LETTER && (
        <text
          x={px}
          y={py}
          direction="ltr"
          textAnchor="middle"
          dominantBaseline="central"
          fontSize={Math.round(Math.min(radius * 1.15, 18) * 10) / 10}
          fontWeight={600}
          fill={obj.light ? 'var(--color-neutral-800)' : 'var(--color-card)'}
          style={{ fontFamily: SCENE_FONT, unicodeBidi: 'isolate' }}
        >
          {obj.text}
        </text>
      )}
    </g>
  );
}
