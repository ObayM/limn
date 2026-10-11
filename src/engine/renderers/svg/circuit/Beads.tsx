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

export function evenGap(loop: number | undefined): number {
  if (!loop || !Number.isFinite(loop)) return BEAD_GAP;
  return loop / Math.max(1, Math.round(loop / BEAD_GAP));
}

export default function Beads({
  from,
  to,
  current,
  iref,
  offset,
  gap = BEAD_GAP,
  hidden = false,
}: {
  from: V2;
  to: V2;
  current: number;
  iref: number;
  offset: number;
  gap?: number;
  hidden?: boolean;
}) {
  const group = useRef<SVGGElement>(null);
  const speed = useRef(0);
  const phase = useRef(0);
  const [x1, y1] = from;
  const [x2, y2] = to;
  const length = Math.hypot(x2 - x1, y2 - y1);
  const ux = (x2 - x1) / length;
  const uy = (y2 - y1) / length;
  const count = Math.ceil(length / gap) + 1;

  useEffect(() => {
    const v = Number.isFinite(current) ? (TOP_SPEED * current) / iref : 0;
    speed.current = Math.max(-MAX_SPEED, Math.min(MAX_SPEED, v));
  }, [current, iref]);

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
        dot.setAttribute('r', String(BEAD_R));
        dot.setAttribute('cx', String(x1 + ux * x));
        dot.setAttribute('cy', String(y1 + uy * x));
      }
    };
    place();
    if (prefersReducedMotion()) return;
    return onFrame((dt) => {
      if (!speed.current) return;
      phase.current = (phase.current + speed.current * dt) % (gap * 1000);
      place();
    });
  }, [x1, y1, ux, uy, length, offset, gap]);

  const xs = slots(0, offset, length, gap);
  return (
    <g ref={group} pointerEvents="none" visibility={hidden ? 'hidden' : undefined} data-beads="">
      {Array.from({ length: count }, (_, i) => {
        const x = xs[i];
        return (
          <circle
            key={i}
            cx={x === undefined ? x1 : x1 + ux * x}
            cy={x === undefined ? y1 : y1 + uy * x}
            r={x === undefined ? 0 : BEAD_R}
            fill="var(--color-neutral-800)"
            stroke="var(--color-card)"
            strokeWidth={1}
          />
        );
      })}
    </g>
  );
}
