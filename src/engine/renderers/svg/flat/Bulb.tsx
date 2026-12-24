import { useId } from 'react';
import { LINE, SLATE, SLATE_RIM } from './skin';

const GLASS = 'M-24 -20H24A20 20 0 0 1 24 20H-24A20 20 0 0 1 -24 -20Z';
const FILAMENT = 'M-40 0H-28q3.5 -11 7 0t7 0t7 0t7 0t7 0t7 0t7 0t7 0H40';
const HEAT: [number, string][] = [
  [0, '#8a8a8a'],
  [0.04, '#8f3a22'],
  [0.15, '#d9532a'],
  [0.3, '#f58a3c'],
  [0.5, '#ffc15a'],
  [0.75, '#ffe9a6'],
  [1, '#fffaf0'],
];
const GLOW: [number, 'near' | 'away', number][] = [
  [0, 'near', 0.45],
  [0.25, 'near', 0.3],
  [0.4, 'away', 0.16],
  [0.6, 'away', 0.06],
  [0.8, 'away', 0.015],
  [1, 'away', 0],
];

const unit = (v: number) => Math.min(1, Math.max(0, v));
const channels = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));

export function mix(from: string, to: string, t: number): string {
  const [p, q] = [channels(from), channels(to)];
  return `rgb(${p.map((v, i) => Math.round(v + (q[i] - v) * t)).join(', ')})`;
}

export function heat(u: number): string {
  const i = Math.max(
    1,
    HEAT.findIndex(([at]) => u <= at)
  );
  const [[from, cold], [to, hot]] = [HEAT[i - 1], HEAT[i]];
  return mix(cold, hot, (u - from) / (to - from));
}

export function Glow({ lit, at, reach }: { lit: number; at: [number, number]; reach: number }) {
  const id = useId();
  if (lit <= 0) return null;
  const warm = Math.min(1, lit * 1.3);
  const ink = { near: mix('#e0561e', '#ffe08a', warm), away: mix('#c9481f', '#ffcb52', warm) };
  return (
    <g className="look-lit" opacity={Math.min(1, lit * 1.7)} pointerEvents="none">
      <radialGradient id={id}>
        {GLOW.map(([offset, part, alpha]) => (
          <stop key={offset} offset={offset} stopColor={ink[part]} stopOpacity={alpha} />
        ))}
      </radialGradient>
      <circle cx={at[0]} cy={at[1]} r={reach} fill={`url(#${id})`} />
    </g>
  );
}

export function Bulb({ lit }: { lit: number }) {
  const id = useId();
  const hot = heat(lit);
  const warm = Math.min(1, lit * 1.3);
  const wire = { d: FILAMENT, fill: 'none', stroke: hot, strokeLinecap: 'round' } as const;
  return (
    <g className="look-lit" strokeLinejoin="round">
      <radialGradient id={id} gradientUnits="userSpaceOnUse" cx={0} cy={0} r={44}>
        <stop offset={0} stopColor={hot} />
        <stop
          offset={0.3 + 0.3 * lit}
          stopColor={mix('#e86a2a', '#ffe896', warm)}
          stopOpacity={unit(lit * 2.4 - 0.25)}
        />
        <stop
          offset={1}
          stopColor={mix('#d9532a', '#ffd45c', warm)}
          stopOpacity={unit((lit - 0.25) * 1.7)}
        />
      </radialGradient>
      <path d={GLASS} fill="var(--look-glass)" />
      <path d={GLASS} fill={`url(#${id})`} opacity={Math.min(1, lit * 3)} />
      <path
        d={GLASS}
        fill="none"
        stroke={mix(SLATE_RIM, '#ffd45c', unit((lit - 0.15) * 1.5))}
        strokeWidth={LINE}
      />
      <path {...wire} strokeWidth={12} opacity={0.4 * Math.min(1, lit * 2.5)} />
      <path {...wire} strokeWidth={LINE} />
      {[-60, 40].map((x) => (
        <rect
          key={x}
          x={x}
          y={-14}
          width={20}
          height={28}
          rx={5}
          fill={SLATE}
          stroke={SLATE_RIM}
          strokeWidth={LINE}
        />
      ))}
    </g>
  );
}
