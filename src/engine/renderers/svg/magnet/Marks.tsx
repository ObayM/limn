import { px } from '@/engine/renderers/svg/coords';

export function Mark({
  x,
  y,
  r,
  out,
  opacity = 1,
}: {
  x: number;
  y: number;
  r: number;
  out: boolean;
  opacity?: number;
}) {
  if (out)
    return (
      <circle
        cx={px(x)}
        cy={px(y)}
        r={px(Math.max(1.2, r * 0.45))}
        stroke="none"
        opacity={px(opacity)}
      />
    );
  const d = r * 0.8;
  return (
    <path
      d={`M ${px(x - d)} ${px(y - d)} L ${px(x + d)} ${px(y + d)} M ${px(x - d)} ${px(y + d)} L ${px(x + d)} ${px(y - d)}`}
      fill="none"
      strokeWidth={1.6}
      strokeLinecap="round"
      opacity={px(opacity)}
    />
  );
}

export function arrowHead(x: number, y: number, angle: number, size: number): string {
  const spread = Math.PI / 7;
  const back = (a: number) => [x - size * Math.cos(a), y - size * Math.sin(a)];
  const [ax, ay] = back(angle - spread);
  const [bx, by] = back(angle + spread);
  return `${px(x)},${px(y)} ${px(ax)},${px(ay)} ${px(bx)},${px(by)}`;
}

export function KeepOut({ x, y, r }: { x: number; y: number; r: number }) {
  return (
    <path
      data-curve
      d={`M ${px(x - r)} ${px(y)} L ${px(x + r)} ${px(y)} M ${px(x)} ${px(y - r)} L ${px(x)} ${px(y + r)}`}
      fill="none"
      stroke="none"
    />
  );
}
