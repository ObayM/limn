import { evalNumber } from '@/engine/runtime/eval';
import { resolveColor } from '@/engine/colors';
import { BAR_WIDTH } from '@/engine/magnet/solve';
import type { MagnetIR } from '@/engine/magnet/parts';
import type { PrimProps } from '@/engine/renderers/svg/types';
import { px } from '@/engine/renderers/svg/coords';
import { useT } from '@/components/i18n/LocaleProvider';

const N = resolveColor('danger');
const S = resolveColor('primary');

export default function Magnet({ obj, scope, cx }: PrimProps) {
  const t = useT();
  const m = obj as MagnetIR;
  const [x1, y1] = [cx.toX(evalNumber(m.x1, scope)), cx.toY(evalNumber(m.y1, scope))];
  const [x2, y2] = [cx.toX(evalNumber(m.x2, scope)), cx.toY(evalNumber(m.y2, scope))];
  const len = Math.hypot(x2 - x1, y2 - y1);
  if (![x1, y1, x2, y2].every(Number.isFinite) || !(len > 0)) return null;
  const half = (BAR_WIDTH * len) / 2;
  const [nx, ny] = [-(y2 - y1) / len, (x2 - x1) / len];
  const [mx, my] = [(x1 + x2) / 2, (y1 + y2) / 2];
  const quad = (ax: number, ay: number, bx: number, by: number) =>
    [
      [ax + nx * half, ay + ny * half],
      [bx + nx * half, by + ny * half],
      [bx - nx * half, by - ny * half],
      [ax - nx * half, ay - ny * half],
    ]
      .map(([x, y]) => `${px(x)},${px(y)}`)
      .join(' ');
  const font = Math.max(12, Math.min(26, half * 1.1));
  const letter = (x: number, y: number, text: string, fill: string) => (
    <text
      x={px(x)}
      y={px(y)}
      fontSize={px(font)}
      fontWeight={700}
      textAnchor="middle"
      dominantBaseline="central"
      fill={fill}
    >
      {text}
    </text>
  );
  return (
    <g role="img" aria-label={t('scene.magnetBar', { id: m.id })}>
      <polygon points={quad(x1, y1, mx, my)} fill={N} fillOpacity={0.24} stroke="none" />
      <polygon points={quad(mx, my, x2, y2)} fill={S} fillOpacity={0.24} stroke="none" />
      <polygon
        points={quad(x1, y1, x2, y2)}
        fill="none"
        stroke="var(--color-neutral-700)"
        strokeWidth={m.strokeWidth ?? 2}
        strokeLinejoin="round"
      />
      {letter((x1 + mx) / 2, (y1 + my) / 2, 'N', N)}
      {letter((x2 + mx) / 2, (y2 + my) / 2, 'S', S)}
    </g>
  );
}
