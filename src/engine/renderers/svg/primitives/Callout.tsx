import { evalNumber, interpolate } from '@/engine/runtime/eval';
import { resolveColor } from '@/engine/colors';
import type { PrimProps } from '@/engine/renderers/svg/types';
import { useSceneText } from '@/engine/artex/context';
import { useLook } from '@/engine/look';
import Name from '@/engine/renderers/svg/flat/Name';
import { NOTE_SIZE, NOTE_STROKE, along, dist, type Vec } from './note';

export default function Callout({ obj, scope, cx }: PrimProps) {
  const sceneText = useSceneText();
  const look = useLook();
  const p: Vec = [cx.toX(evalNumber(obj.x, scope)), cx.toY(evalNumber(obj.y, scope))];
  const t: Vec = [cx.toX(evalNumber(obj.tx, scope)), cx.toY(evalNumber(obj.ty, scope))];
  if (![...p, ...t].every(Number.isFinite)) return null;
  const size = obj.fontSize ?? NOTE_SIZE;
  const dx = t[0] - p[0];
  const dy = t[1] - p[1];
  const far = dist(dx, dy);
  const sideways = Math.abs(dx) > 8;
  const from: Vec = sideways
    ? [p[0] + Math.sign(dx) * 6, p[1]]
    : [p[0], p[1] + Math.sign(dy) * size * 0.75];
  const reach = dist(t[0] - from[0], t[1] - from[1]);
  const to = reach > 4 ? along(t, [(from[0] - t[0]) / reach, (from[1] - t[1]) / reach], 3) : t;
  const color = resolveColor(obj.color ?? 'neutral');
  const anchor = !sideways ? 'middle' : dx < 0 ? 'start' : 'end';

  return (
    <g>
      {far > 12 && (
        <line
          x1={from[0]}
          y1={from[1]}
          x2={to[0]}
          y2={to[1]}
          stroke={color}
          strokeWidth={obj.strokeWidth ?? NOTE_STROKE}
          strokeLinecap="round"
        />
      )}
      <circle cx={t[0]} cy={t[1]} r={3} fill={color} />
      {look ? (
        <Name x={p[0]} y={p[1] + 0.35 * size} text={obj.text} {...{ scope, color, size, anchor }} />
      ) : (
        <text
          data-label
          x={p[0]}
          y={p[1]}
          direction="ltr"
          style={{ unicodeBidi: 'isolate' }}
          textAnchor={anchor}
          dominantBaseline="central"
          fontSize={size}
          fontWeight={600}
          fill={color}
        >
          {sceneText(interpolate(obj.text, scope))}
        </text>
      )}
    </g>
  );
}
