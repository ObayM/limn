import { useMemo } from 'react';
import { resolveColor } from '@/engine/colors';
import { traceLines, type FieldLine } from '@/engine/magnet/lines';
import type { LinesIR } from '@/engine/magnet/parts';
import type { PrimProps } from '@/engine/renderers/svg/types';
import { px } from '@/engine/renderers/svg/coords';
import { arrowHead } from './Marks';
import { useT } from '@/components/i18n/LocaleProvider';
import { useMagnet } from './useMagnet';

const MIN_GAP = 1.6;
const HEAD = 7;

type P = [number, number];

function toPixels(line: FieldLine, cx: PrimProps['cx']): P[] {
  const out: P[] = [];
  for (const [x, y] of line.pts) {
    const p: P = [cx.toX(x), cx.toY(y)];
    const last = out[out.length - 1];
    if (!last || Math.hypot(p[0] - last[0], p[1] - last[1]) >= MIN_GAP) out.push(p);
  }
  const first = out[0];
  const last = out[out.length - 1];
  if (line.closed && out.length > 2 && (last[0] !== first[0] || last[1] !== first[1]))
    out.push(first);
  return out;
}

function heads(pts: P[], closed: boolean): { at: P; angle: number }[] {
  const lengths = [0];
  for (let i = 1; i < pts.length; i++)
    lengths.push(lengths[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  const total = lengths[lengths.length - 1];
  if (total < 40) return [];
  const fractions = closed ? [0.25, 0.75] : total > 220 ? [0.3, 0.7] : [0.5];
  return fractions.map((f) => {
    const target = total * f;
    let i = 1;
    while (i < pts.length - 1 && lengths[i] < target) i++;
    const [a, b] = [pts[i - 1], pts[i]];
    const t = (target - lengths[i - 1]) / Math.max(lengths[i] - lengths[i - 1], 1e-9);
    return {
      at: [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t],
      angle: Math.atan2(b[1] - a[1], b[0] - a[0]),
    };
  });
}

export default function FieldLines({ obj, cx }: PrimProps) {
  const magnet = useMagnet();
  const t = useT();
  const lines = obj as LinesIR;
  const [x0, x1] = cx.xDomain;
  const [y0, y1] = cx.yDomain;
  const sources = magnet?.sources;
  const key = sources ? JSON.stringify(sources) : '';
  const traced = useMemo(
    () => (sources ? traceLines(sources, lines.of, lines.count, { x0, y0, x1, y1 }) : []),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [key, lines.of, lines.count, x0, y0, x1, y1]
  );
  const color = resolveColor(obj.color ?? 'field');
  const drawn = traced.map((line) => {
    const pts = toPixels(line, cx);
    return { pts, closed: line.closed };
  });
  return (
    <g
      fill="none"
      stroke={color}
      pointerEvents="none"
      role="img"
      aria-label={t('scene.fieldLines', { id: lines.of })}
    >
      {drawn.map(({ pts }, i) =>
        pts.length < 2 ? null : (
          <path
            key={i}
            data-curve
            d={`M ${pts.map(([x, y]) => `${px(x)} ${px(y)}`).join(' L ')}`}
            strokeWidth={obj.strokeWidth ?? 1.8}
            strokeLinejoin="round"
            strokeLinecap="round"
            opacity={0.85}
          />
        )
      )}
      {drawn.flatMap(({ pts, closed }, i) =>
        heads(pts, closed).map(({ at, angle }, j) => (
          <polygon
            key={`${i}:${j}`}
            points={arrowHead(at[0], at[1], angle, HEAD)}
            fill={color}
            stroke="none"
          />
        ))
      )}
    </g>
  );
}
