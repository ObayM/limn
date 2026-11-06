import { useId } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import { evalBool, evalNumber } from '@/engine/runtime/eval';
import {
  BUBBLES,
  DEFAULT_LEVEL,
  colourVar,
  isPale,
  speckles,
  stripBottom,
  tubeGeometry,
} from '@/engine/chem/tube';
import type { PrimProps } from '@/engine/renderers/svg/types';

const GLASS = 'var(--color-neutral-500)';
const EDGE = 'var(--color-neutral-400)';
const STOPPER = 'var(--color-neutral-300)';
const CARD = 'var(--color-card)';
const GLASS_WIDTH = 1.6;
const CLOUD = speckles(34);
const POWDER = speckles(12);

const clamp01 = (v: number) => (Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 0);
const num = (e: unknown, scope: PrimProps['scope']) => clamp01(evalNumber(e as never, scope));

export default function Tube({ obj, scope, cx }: PrimProps) {
  const clip = `tube-${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  const g = tubeGeometry(obj.size);
  const u = Math.abs(cx.toX(1) - cx.toX(0));
  if (![cx.toX(obj.x), cx.toY(obj.y), u, obj.size].every(Number.isFinite) || !(u > 0)) return null;

  const X = (dx: number) => cx.toX(obj.x + dx);
  const Y = (dy: number) => cx.toY(obj.y + dy);
  const level = obj.level === undefined ? null : num(obj.level, scope);
  const top = level === null ? g.floor : g.surface(level);
  const r = g.inner;

  const interior = `M ${X(-r)} ${Y(g.mouth)} L ${X(-r)} ${Y(g.outer)} A ${r * u} ${r * u} 0 0 0 ${X(r)} ${Y(g.outer)} L ${X(r)} ${Y(g.mouth)} Z`;
  const band = (from: number, to: number) => ({
    x: X(-r),
    y: Y(to),
    width: 2 * r * u,
    height: Math.max(0, (to - from) * u),
  });
  const inside = (children: ReactNode) => (
    <>
      <defs>
        <clipPath id={clip}>
          <path d={interior} />
        </clipPath>
      </defs>
      <g clipPath={`url(#${clip})`}>{children}</g>
    </>
  );
  const fade = (opacity: number): CSSProperties => ({ opacity });

  switch (obj.piece) {
    case 'liquid': {
      const mix = obj.turn ? num(obj.mix, scope) : 0;
      const bubbling = obj.bubbles !== undefined && evalBool(obj.bubbles, scope);
      const reach = Math.max(0, top - g.floor - 0.06 * g.size);
      return (
        <g>
          {inside(
            <>
              <rect {...band(0, top)} fill={colourVar(obj.liquid)} />
              {obj.turn && (
                <rect
                  {...band(0, top)}
                  className="tube-fade"
                  fill={colourVar(obj.turn)}
                  style={fade(mix)}
                />
              )}
              {bubbling &&
                BUBBLES.map((b, i) => (
                  <circle
                    key={i}
                    className="tube-bubble"
                    cx={X(b.u * r * 0.8)}
                    cy={Y(g.floor + b.from * (top - g.floor))}
                    r={b.r * 0.022 * g.size * u}
                    fill={CARD}
                    fillOpacity={0.85}
                    stroke={GLASS}
                    strokeWidth={0.7}
                    style={
                      {
                        '--rise': `${-(1 - b.from) * reach * u}px`,
                        animationDelay: `${-b.delay}s`,
                      } as CSSProperties
                    }
                  />
                ))}
            </>
          )}
          <line
            x1={X(-r)}
            x2={X(r)}
            y1={Y(top)}
            y2={Y(top)}
            stroke={GLASS}
            strokeOpacity={0.55}
            strokeWidth={1.2}
          />
        </g>
      );
    }
    case 'solid': {
      const amount = num(obj.amount, scope);
      const settled = level === null || evalBool(obj.settled, scope);
      const sit = g.floor + g.settled;
      const dot = (s: { u: number; v: number; r: number }, from: number, to: number, i: number) => (
        <circle
          key={i}
          cx={X(-r + (0.06 + 0.88 * s.u) * 2 * r)}
          cy={Y(from + (0.06 + 0.88 * s.v) * (to - from))}
          r={s.r * 0.012 * g.size * u}
          fill={colourVar(obj.solid)}
          stroke={isPale(obj.solid) ? EDGE : 'none'}
          strokeWidth={0.5}
        />
      );
      return inside(
        <>
          {level !== null && (
            <g className="tube-fade" style={fade(settled ? 0 : amount)}>
              <rect {...band(g.floor, top)} fill={colourVar(obj.solid)} fillOpacity={0.45} />
              {CLOUD.map((s, i) => dot(s, g.floor, top, i))}
            </g>
          )}
          <g
            className="tube-heap"
            style={{
              opacity: settled && amount > 0 ? 1 : 0,
              transform: `scaleY(${0.3 + 0.7 * amount})`,
            }}
          >
            <rect {...band(0, sit)} fill={colourVar(obj.solid)} />
            <line x1={X(-r)} x2={X(r)} y1={Y(sit)} y2={Y(sit)} stroke={EDGE} strokeWidth={1.3} />
            {POWDER.map((s, i) => dot(s, 0, sit, i))}
          </g>
        </>
      );
    }
    case 'ring': {
      const mid = (g.floor + top) / 2;
      return inside(
        <rect
          {...band(mid - g.ringHalf, mid + g.ringHalf)}
          className="tube-fade"
          fill={colourVar(obj.ring)}
          style={fade(evalBool(obj.ringed, scope) ? 0.92 : 0)}
        />
      );
    }
    case 'vapour':
      return inside(
        <rect
          {...band(top, g.mouth)}
          className="tube-fade"
          fill={colourVar(obj.vapour)}
          style={fade(0.75 * num(obj.fumes, scope))}
        />
      );
    case 'glass':
      return (
        <g
          fill="none"
          stroke={GLASS}
          strokeWidth={GLASS_WIDTH}
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path
            d={`M ${X(-g.outer)} ${Y(g.mouth)} L ${X(-g.outer)} ${Y(g.outer)} A ${g.outer * u} ${g.outer * u} 0 0 0 ${X(g.outer)} ${Y(g.outer)} L ${X(g.outer)} ${Y(g.mouth)}`}
          />
          <line
            x1={X(-g.outer - g.lip)}
            x2={X(g.outer + g.lip)}
            y1={Y(g.mouth)}
            y2={Y(g.mouth)}
            strokeWidth={GLASS_WIDTH * 1.4}
          />
        </g>
      );
    case 'strip': {
      const bottom = stripBottom(g, level);
      const turned = obj.stripTurn ? num(obj.stripMix, scope) : 0;
      const box = {
        x: X(-g.strip.half),
        y: Y(g.strip.top),
        width: 2 * g.strip.half * u,
        height: Math.max(0, (g.strip.top - bottom) * u),
      };
      return (
        <g>
          <rect {...box} fill={colourVar(obj.strip)} />
          {obj.stripTurn && (
            <rect
              {...box}
              className="tube-fade"
              fill={colourVar(obj.stripTurn)}
              style={fade(turned)}
            />
          )}
          <rect {...box} fill="none" stroke={GLASS} strokeWidth={0.9} />
        </g>
      );
    }
    case 'flame': {
      const s = g.size;
      const d = (pts: [number, number][]) =>
        `M ${X(pts[0][0] * s)} ${Y(pts[0][1] * s)} ` +
        `C ${X(pts[1][0] * s)} ${Y(pts[1][1] * s)} ${X(pts[2][0] * s)} ${Y(pts[2][1] * s)} ${X(pts[3][0] * s)} ${Y(pts[3][1] * s)} ` +
        `C ${X(pts[4][0] * s)} ${Y(pts[4][1] * s)} ${X(pts[5][0] * s)} ${Y(pts[5][1] * s)} ${X(pts[6][0] * s)} ${Y(pts[6][1] * s)} ` +
        `C ${X(pts[7][0] * s)} ${Y(pts[7][1] * s)} ${X(pts[8][0] * s)} ${Y(pts[8][1] * s)} ${X(pts[9][0] * s)} ${Y(pts[9][1] * s)} Z`;
      const flame = d([
        [0, -0.01],
        [0.02, -0.09],
        [0.075, -0.15],
        [0.075, -0.22],
        [0.075, -0.28],
        [0.04, -0.31],
        [0, -0.31],
        [-0.04, -0.31],
        [-0.075, -0.28],
        [-0.075, -0.22],
      ]);
      const inner = d([
        [0, -0.12],
        [0.01, -0.16],
        [0.035, -0.19],
        [0.035, -0.23],
        [0.035, -0.26],
        [0.02, -0.28],
        [0, -0.28],
        [-0.02, -0.28],
        [-0.035, -0.26],
        [-0.035, -0.23],
      ]);
      return (
        <g className="tube-fade" style={fade(evalBool(obj.heat, scope) ? 1 : 0)}>
          <path
            d={flame}
            fill={colourVar('orange')}
            stroke={colourVar('reddishbrown')}
            strokeWidth={0.8}
          />
          <path d={inner} fill={colourVar('yellow')} />
        </g>
      );
    }
    case 'delivery': {
      const to = obj.to as { x: number; y: number; size: number } | undefined;
      const stopper = [
        [-r * 0.9, g.mouth - 0.05 * g.size],
        [r * 0.9, g.mouth - 0.05 * g.size],
        [g.outer + g.lip, g.stopperTop],
        [-g.outer - g.lip, g.stopperTop],
      ]
        .map(([dx, dy]) => `${X(dx)},${Y(dy)}`)
        .join(' ');
      if (!to) return <polygon points={stopper} fill={STOPPER} stroke={GLASS} strokeWidth={1.2} />;
      const tx = to.x - obj.x;
      const ty = to.y - obj.y;
      const rise = Math.max(g.rise, ty + to.size * 1.2);
      const end = ty + 0.25 * to.size;
      const rc = Math.min(0.12 * g.size, Math.abs(tx) / 2, (rise - g.stopperTop) / 2);
      const dir = tx >= 0 ? 1 : -1;
      const d =
        rc > 0
          ? `M ${X(0)} ${Y(g.stopperTop)} L ${X(0)} ${Y(rise - rc)} Q ${X(0)} ${Y(rise)} ${X(dir * rc)} ${Y(rise)} L ${X(tx - dir * rc)} ${Y(rise)} Q ${X(tx)} ${Y(rise)} ${X(tx)} ${Y(rise - rc)} L ${X(tx)} ${Y(end)}`
          : `M ${X(0)} ${Y(g.stopperTop)} L ${X(0)} ${Y(rise)} L ${X(tx)} ${Y(rise)} L ${X(tx)} ${Y(end)}`;
      return (
        <g>
          <polygon points={stopper} fill={STOPPER} stroke={GLASS} strokeWidth={1.2} />
          <g fill="none" strokeLinecap="round" strokeLinejoin="round">
            <path d={d} stroke={GLASS} strokeWidth={4} />
            <path d={d} stroke={CARD} strokeWidth={1.6} />
          </g>
        </g>
      );
    }
    case 'dropper': {
      const s = g.size;
      const wide = 0.04 * s;
      const tipW = 0.012 * s;
      const shoulder = g.dropperTip + 0.12 * s;
      const barrelTop = g.dropperTop - 0.18 * s;
      const barrel = `M ${X(-tipW)} ${Y(g.dropperTip)} L ${X(-wide)} ${Y(shoulder)} L ${X(-wide)} ${Y(barrelTop)} L ${X(wide)} ${Y(barrelTop)} L ${X(wide)} ${Y(shoulder)} L ${X(tipW)} ${Y(g.dropperTip)} Z`;
      const falling = obj.falls !== undefined && evalBool(obj.falls, scope);
      const start = g.dropperTip - 0.03 * s;
      const fall = Math.max(0, start - top) * u;
      return (
        <g>
          <path d={barrel} fill={CARD} stroke={GLASS} strokeWidth={1.3} strokeLinejoin="round" />
          <rect
            x={X(-0.05 * s)}
            y={Y(g.dropperTop)}
            width={0.1 * s * u}
            height={0.19 * s * u}
            rx={0.04 * s * u}
            fill={STOPPER}
            stroke={GLASS}
            strokeWidth={1.3}
          />
          {falling && (
            <circle
              className="tube-drop"
              cx={X(0)}
              cy={Y(start)}
              r={0.022 * s * u}
              fill={colourVar('colourless')}
              stroke={GLASS}
              strokeWidth={0.9}
              style={{ '--fall': `${fall}px` } as CSSProperties}
            />
          )}
        </g>
      );
    }
    default:
      return null;
  }
}
