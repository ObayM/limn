import { evalNumber, interpolate } from '@/engine/runtime/eval';
import { resolveColor, GROUND, LABEL_HALO } from '@/engine/colors';
import { useSceneText } from '@/engine/artex/context';
import { NEUTRAL } from '@/engine/magnet/solve';
import type { ProbeIR } from '@/engine/magnet/parts';
import type { PrimProps } from '@/engine/renderers/svg/types';
import { px } from '@/engine/renderers/svg/coords';
import { KeepOut, arrowHead } from './Marks';
import { useT } from '@/components/i18n/LocaleProvider';
import { useMagnet } from './useMagnet';

const INK = 'var(--color-neutral-700)';
const RING = 15;
const NEEDLE = 12;

export const arrowLength = (b: number) => Math.max(10, Math.min(60, 10 + 8 * (Math.log10(b) + 9)));

export default function Probe({ obj, scope, cx }: PrimProps) {
  const magnet = useMagnet();
  const t = useT();
  const sceneText = useSceneText();
  const p = obj as ProbeIR;
  const [x, y] = [cx.toX(evalNumber(p.x, scope)), cx.toY(evalNumber(p.y, scope))];
  if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
  const drawn = magnet?.probes[p.id]?.drawn ?? [0, 0, 0];
  const size = Math.hypot(drawn[0], drawn[1]);
  const idle = !(size >= NEUTRAL);
  const angle = idle ? -Math.PI / 2 : Math.atan2(-drawn[1], drawn[0]);
  const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
  const field = resolveColor('field');
  const label = p.label ? sceneText(interpolate(p.label, scope)) : null;
  const reach = p.compass ? RING + 3 : 6;
  const len = arrowLength(size);
  const [tx, ty] = [x + cos * (reach + len), y + sin * (reach + len)];
  const needle = (sign: 1 | -1) => {
    const [ex, ey] = [x + sign * cos * NEEDLE, y + sign * sin * NEEDLE];
    const [wx, wy] = [-sin * 4, cos * 4];
    return `${px(ex)},${px(ey)} ${px(x + wx)},${px(y + wy)} ${px(x - wx)},${px(y - wy)}`;
  };

  return (
    <g
      role="img"
      aria-label={t(idle ? 'scene.fieldProbeZero' : 'scene.fieldProbe', { id: p.id })}
      pointerEvents="none"
    >
      <KeepOut x={x} y={y} r={p.compass ? RING : 6} />
      {p.compass && (
        <g opacity={idle ? 0.4 : 1}>
          <circle
            cx={px(x)}
            cy={px(y)}
            r={RING}
            fill={GROUND}
            stroke="var(--color-neutral-400)"
            strokeWidth={1.5}
          />
          <polygon
            points={needle(-1)}
            fill="var(--color-neutral-300)"
            stroke={INK}
            strokeWidth={1}
            strokeLinejoin="round"
          />
          <polygon
            points={needle(1)}
            fill={resolveColor('danger')}
            stroke={INK}
            strokeWidth={1}
            strokeLinejoin="round"
          />
        </g>
      )}
      {p.arrow && !idle && (
        <g stroke={field} fill={field}>
          <line
            x1={px(x + cos * reach)}
            y1={px(y + sin * reach)}
            x2={px(tx - cos * 5)}
            y2={px(ty - sin * 5)}
            strokeWidth={3}
            strokeLinecap="round"
          />
          <polygon points={arrowHead(tx, ty, angle, 12)} stroke="none" />
        </g>
      )}
      <circle
        cx={px(x)}
        cy={px(y)}
        r={p.compass ? 2.5 : 5}
        fill={INK}
        stroke={LABEL_HALO}
        strokeWidth={1.5}
      />
      {label && (
        <text
          data-label
          x={px(x + (p.compass ? RING : 6) + 7)}
          y={px(y + (p.compass ? RING : 6) + 12)}
          fontSize={13}
          fontWeight={600}
          stroke={LABEL_HALO}
          strokeWidth={3}
          paintOrder="stroke"
          fill={INK}
        >
          {label}
        </text>
      )}
    </g>
  );
}
