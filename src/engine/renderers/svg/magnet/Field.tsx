import type { ReactNode } from 'react';
import { resolveColor } from '@/engine/colors';
import { shortNum } from '@/engine/format';
import type { PrimProps } from '@/engine/renderers/svg/types';
import { px } from '@/engine/renderers/svg/coords';
import { Mark, arrowHead } from './Marks';
import { useT } from '@/components/i18n/LocaleProvider';
import { useMagnet } from './useMagnet';

const CELL = 46;
const LONG = 30;

export default function Field({ obj, cx }: PrimProps) {
  const magnet = useMagnet();
  const t = useT();
  const color = resolveColor(obj.color ?? 'field');
  const live = magnet?.sources.uniforms.find((u) => u.id === obj.id);
  if (!live) return null;
  const [bx, by, bz] = live.B;
  const [x0, x1] = live.region
    ? [
        cx.toX(Math.min(live.region[0], live.region[2])),
        cx.toX(Math.max(live.region[0], live.region[2])),
      ]
    : [0, cx.W];
  const [y0, y1] = live.region
    ? [
        cx.toY(Math.max(live.region[1], live.region[3])),
        cx.toY(Math.min(live.region[1], live.region[3])),
      ]
    : [0, cx.H];
  if (![x0, x1, y0, y1].every(Number.isFinite)) return null;

  const cols = Math.max(1, Math.floor((x1 - x0) / CELL));
  const rows = Math.max(1, Math.floor((y1 - y0) / CELL));
  const [dx, dy] = [(x1 - x0) / cols, (y1 - y0) / rows];
  const inPlane = Math.hypot(bx, by) > 0;
  const angle = Math.atan2(-by, bx);
  const items: ReactNode[] = [];
  for (let i = 0; i < cols; i++)
    for (let j = 0; j < rows; j++) {
      const [x, y] = [x0 + (i + 0.5) * dx, y0 + (j + 0.5) * dy];
      if (inPlane) {
        const [hx, hy] = [Math.cos(angle) * LONG * 0.5, Math.sin(angle) * LONG * 0.5];
        const tip = [x + hx, y + hy];
        items.push(
          <g key={`${i}:${j}`}>
            <line
              x1={px(x - hx)}
              y1={px(y - hy)}
              x2={px(tip[0] - Math.cos(angle) * 4)}
              y2={px(tip[1] - Math.sin(angle) * 4)}
              strokeWidth={2}
              strokeLinecap="round"
            />
            <polygon points={arrowHead(tip[0], tip[1], angle, 9)} stroke="none" />
          </g>
        );
      } else if (bz !== 0) items.push(<Mark key={`${i}:${j}`} x={x} y={y} r={5.5} out={bz > 0} />);
    }

  return (
    <g
      role="img"
      aria-label={
        inPlane
          ? t('scene.fieldAngle', {
              id: obj.id,
              value: shortNum((Math.atan2(by, bx) * 180) / Math.PI),
            })
          : t(bz > 0 ? 'scene.fieldOut' : 'scene.fieldIn', { id: obj.id })
      }
      pointerEvents="none"
    >
      <g fill={color} stroke={color} opacity={0.55}>
        {items}
      </g>
      {live.region && (
        <rect
          x={px(x0)}
          y={px(y0)}
          width={px(x1 - x0)}
          height={px(y1 - y0)}
          fill="none"
          stroke={color}
          strokeWidth={1.5}
          strokeDasharray="7 6"
          opacity={0.6}
        />
      )}
    </g>
  );
}
