'use client';
import { useEffect, useRef } from 'react';
import { onFrame, prefersReducedMotion } from '@/engine/runtime/frames';

export const BEAD_GAP = 24;
const TOP_SPEED = 72;
const MAX_SPEED = 300;
const BEAD_R = 2.6;

type V2 = [number, number];

function slots(phase: number, offset: number, length: number, gap: number): number[] {
  const first = (((phase - offset) % gap) + gap) % gap;
  const out: number[] = [];
  for (let x = first; x <= length; x += gap) out.push(x);
  return out;
}

export function evenGap(loop: number | undefined, usual = BEAD_GAP): number {
  if (!loop || !Number.isFinite(loop)) return usual;
  return loop / Math.max(1, Math.round(loop / usual));
}

export default function Beads({
  from,
  to,
  current,
  iref,
  offset,
  gap = BEAD_GAP,
  hidden = false,
  electrons = false,
  shift = 0,
  flat,
}: {
  from: V2;
  to: V2;
  current: number;
  iref: number;
  offset: number;
  gap?: number;
  hidden?: boolean;
  electrons?: boolean;
  shift?: number;
  flat?: { r: number; fill: string };
}) {
  const group = useRef<SVGGElement>(null);
  const speed = useRef(0);
  const phase = useRef(0);
  const length = Math.hypot(to[0] - from[0], to[1] - from[1]);
  const ux = (to[0] - from[0]) / length;
  const uy = (to[1] - from[1]) / length;
  const r = flat?.r ?? BEAD_R;
  const x1 = from[0] - uy * shift;
  const y1 = from[1] + ux * shift;
  const count = Math.ceil(length / gap) + 1;

  useEffect(() => {
    const v = Number.isFinite(current) ? (TOP_SPEED * current) / iref : 0;
    speed.current = Math.max(-MAX_SPEED, Math.min(MAX_SPEED, electrons ? -v : v));
  }, [current, iref, electrons]);

  useEffect(() => {
    const el = group.current;
    if (!el) return;
    const place = () => {
      const xs = slots(phase.current, offset, length, gap);
      for (let i = 0; i < el.children.length; i++) {
        const dot = el.children[i] as SVGCircleElement;
        const x = xs[i];
        if (x === undefined) {
          dot.setAttribute('r', '0');
          continue;
        }
        dot.setAttribute('r', String(r));
        dot.setAttribute('cx', String(x1 + ux * x));
        dot.setAttribute('cy', String(y1 + uy * x));
      }
    };
    place();
    if (prefersReducedMotion()) return;
    let stop: (() => void) | null = null;
    const run = () => {
      stop ??= onFrame((dt) => {
        if (!speed.current) return;
        phase.current = (phase.current + speed.current * dt) % (gap * 1000);
        place();
      });
    };
    const halt = () => {
      stop?.();
      stop = null;
    };
    const svg = el.ownerSVGElement;
    if (!svg || typeof IntersectionObserver === 'undefined') {
      run();
      return halt;
    }
    const seen = new IntersectionObserver(([entry]) => (entry.isIntersecting ? run() : halt()));
    seen.observe(svg);
    return () => {
      seen.disconnect();
      halt();
    };
  }, [x1, y1, ux, uy, length, offset, gap, r]);

  const xs = slots(0, offset, length, gap);
  return (
    <g
      ref={group}
      pointerEvents="none"
      visibility={hidden ? 'hidden' : undefined}
      data-beads={electrons ? 'electrons' : ''}
    >
      {Array.from({ length: count }, (_, i) => {
        const x = xs[i];
        return (
          <circle
            key={i}
            cx={x === undefined ? x1 : x1 + ux * x}
            cy={x === undefined ? y1 : y1 + uy * x}
            r={x === undefined ? 0 : r}
            fill={flat?.fill ?? (electrons ? 'var(--scene-charge)' : 'var(--color-neutral-800)')}
            stroke={flat ? undefined : 'var(--color-card)'}
            strokeWidth={flat ? undefined : 1}
          />
        );
      })}
    </g>
  );
}
