import { resolveColor } from '@/engine/colors';
import type { PrimProps } from '@/engine/renderers/svg/types';
import { segment } from './note';

export default function Highlight({ obj, scope, cx }: PrimProps) {
  const ends = segment(obj, scope, cx);
  if (!ends) return null;
  const [a, b] = ends;
  const pad = obj.pad ?? 0;
  const w = Math.abs(b[0] - a[0]) + 2 * pad;
  const h = Math.abs(b[1] - a[1]) + 2 * pad;

  return (
    <rect
      x={Math.min(a[0], b[0]) - pad}
      y={Math.min(a[1], b[1]) - pad}
      width={w}
      height={h}
      rx={Math.min(6, w / 2, h / 2)}
      fill={resolveColor(obj.color ?? 'warning')}
      opacity={obj.opacity ?? 0.16}
      pointerEvents="none"
    />
  );
}
