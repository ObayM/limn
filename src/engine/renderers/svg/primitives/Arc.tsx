import { evalNumber, drawOf } from '@/engine/runtime/eval';
import { resolveColor, dash, STROKE } from '@/engine/colors';
import type { PrimProps } from '@/engine/renderers/svg/types';
import { px } from '@/engine/renderers/svg/coords';

export default function Arc({ obj, scope, cx }: PrimProps) {
  const x = evalNumber(obj.x, scope);
  const y = evalNumber(obj.y, scope);
  const r = evalNumber(obj.r, scope);
  const start = (evalNumber(obj.start, scope) * Math.PI) / 180;
  const to = (evalNumber(obj.end, scope) * Math.PI) / 180;
  const k = drawOf(obj, scope);
  const end = k < 1 ? start + (to - start) * k : to;

  const ox = cx.toX(x);
  const oy = cx.toY(y);
  const rpx = Math.abs(cx.toX(x + r) - ox);
  if (![ox, oy, rpx].every(Number.isFinite)) return null;

  // screen y is flipped, so subtract sin
  const sx = px(ox + rpx * Math.cos(start));
  const sy = px(oy - rpx * Math.sin(start));
  const ex = px(ox + rpx * Math.cos(end));
  const ey = px(oy - rpx * Math.sin(end));
  const largeArc = Math.abs(end - start) > Math.PI ? 1 : 0;
  const sweep = end > start ? 0 : 1;

  const color = resolveColor(obj.color);
  return (
    <path
      d={`M ${sx} ${sy} A ${rpx} ${rpx} 0 ${largeArc} ${sweep} ${ex} ${ey}`}
      fill="none"
      stroke={color}
      strokeWidth={obj.strokeWidth ?? STROKE.aux}
      strokeLinecap="round"
      strokeDasharray={dash(obj.style)}
    />
  );
}
