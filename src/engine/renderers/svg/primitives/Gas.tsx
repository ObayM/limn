'use client';
import { memo } from 'react';
import {
  crossings,
  gasTime,
  makeGas,
  wrap,
  type Gas as Model,
  type GasSpec,
  type GasTime,
} from '@/engine/gas';
import { evalBool } from '@/engine/runtime/eval';
import { useSceneTime, type Cond } from '@/engine/runtime/sceneTime';
import type { Scope } from '@/engine/ir/types';
import type { CoordSystem, PrimProps } from '@/engine/renderers/svg/types';

const INSET = 0.06;
const DELAY: [number, number] = [0.05, 0.25];
const ION_R = 3.5;
const EDGE = 2;
const OVERHANG = 36;

type V2 = [number, number];
type Box = { left: number; top: number; width: number; height: number };
type Cut = { id: string; x: number; show?: Cond; count?: Cond };

interface Track {
  length: number;
  width: number;
  ends?: number[];
  place(s: number, u: number): V2;
}

function bandTrack(from: V2, to: V2, cx: CoordSystem): Track & { box: Box; left: number } {
  const left = Math.min(from[0], to[0]);
  const right = Math.max(from[0], to[0]);
  const top = Math.max(from[1], to[1]);
  const width = Math.abs(to[1] - from[1]);
  const box = {
    left: cx.toX(left),
    top: cx.toY(top),
    width: Math.abs(cx.toX(right) - cx.toX(left)),
    height: Math.abs(cx.toY(top - width) - cx.toY(top)),
  };
  return {
    length: right - left,
    width,
    box,
    left,
    place: (s, u) => [cx.toX(left + s), cx.toY(top - u)],
  };
}

function loopTrack(path: V2[], width: number, cx: CoordSystem): Track {
  const pts = [...path, path[0]];
  const ends = [0];
  for (let i = 1; i < pts.length; i++)
    ends.push(ends[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  return {
    length: ends[ends.length - 1],
    width,
    ends,
    place(s, u) {
      let k = 1;
      while (k < ends.length - 1 && ends[k] < s) k++;
      const [ax, ay] = pts[k - 1];
      const [bx, by] = pts[k];
      const seg = ends[k] - ends[k - 1] || 1;
      const t = (s - ends[k - 1]) / seg;
      const off = u - width / 2;
      const nx = -(by - ay) / seg;
      const ny = (bx - ax) / seg;
      return [cx.toX(ax + (bx - ax) * t + nx * off), cx.toY(ay + (by - ay) * t + ny * off)];
    },
  };
}

const Lattice = memo(function Lattice({
  left,
  top,
  width,
  height,
  pitch,
}: Box & { pitch: number }) {
  const rows = Math.max(1, Math.round(height / pitch));
  const cols = Math.ceil(width / pitch);
  const ions = [];
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < cols; i++) {
      ions.push(
        <circle
          key={`${i}-${j}`}
          cx={left + (i + 0.5) * pitch}
          cy={top + (j + 0.5) * (height / rows)}
          r={ION_R}
        />
      );
    }
  }
  return <g fill="var(--color-neutral-300)">{ions}</g>;
});

function Band({ box, pitch }: { box: Box; pitch: number }) {
  return (
    <>
      <rect
        x={box.left}
        y={box.top}
        width={box.width}
        height={box.height}
        fill="var(--color-card)"
      />
      <g stroke="var(--color-neutral-300)" strokeWidth={EDGE}>
        <line
          x1={box.left}
          x2={box.left + box.width}
          y1={box.top + EDGE / 2}
          y2={box.top + EDGE / 2}
        />
        <line
          x1={box.left}
          x2={box.left + box.width}
          y1={box.top + box.height - EDGE / 2}
          y2={box.top + box.height - EDGE / 2}
        />
      </g>
      {pitch > 0 && <Lattice {...box} pitch={pitch} />}
    </>
  );
}

function Tube({
  path,
  thick,
  gap,
  cx,
}: {
  path: V2[];
  thick: number;
  gap?: number;
  cx: CoordSystem;
}) {
  const n = path.length;
  const round =
    gap === undefined ? path : Array.from({ length: n }, (_, i) => path[(gap + 1 + i) % n]);
  const d = `${round.map(([x, y], i) => `${i ? 'L' : 'M'} ${cx.toX(x)} ${cx.toY(y)}`).join(' ')}${gap === undefined ? ' Z' : ''}`;
  return (
    <g fill="none" strokeLinejoin="round">
      <path d={d} stroke="var(--color-neutral-300)" strokeWidth={thick + 2 * EDGE} />
      <path d={d} stroke="var(--color-card)" strokeWidth={thick} />
    </g>
  );
}

function Count({ x, y, size, value }: { x: number; y: number; size: number; value: number }) {
  const digits = String(Math.abs(value));
  return (
    <g className="font-mono" fontSize={size} fontWeight={500} fill="var(--color-neutral-900)">
      <text x={x} y={y} textAnchor="middle" dominantBaseline="central">
        {digits}
      </text>
      {value < 0 && (
        <text x={x - digits.length * 0.3 * size} y={y} textAnchor="end" dominantBaseline="central">
          {'−'}
        </text>
      )}
    </g>
  );
}

function nearest(gas: Model, track: Track, t: GasTime, x: number, inset: number): number {
  let best = -1;
  let gap = Infinity;
  for (let i = 0; i < gas.spec.count; i++) {
    const [px] = track.place(wrap(gas.along(i, t.tau) + t.shift, track.length), inset);
    if (Math.abs(px - x) < gap) {
      gap = Math.abs(px - x);
      best = i;
    }
  }
  return best;
}

const made = new Map<string, Model>();

function gasFor(spec: GasSpec): Model {
  const key = JSON.stringify(spec);
  let gas = made.get(key);
  if (!gas) {
    if (made.size > 32) made.clear();
    gas = makeGas(spec);
    made.set(key, gas);
  }
  return gas;
}

const on = (cond: Cond | undefined, scope: Scope, fallback: boolean) =>
  cond === undefined ? fallback : evalBool(cond, scope);

export default function Gas({ obj, scope, cx }: PrimProps) {
  const time = useSceneTime();
  const path = obj.path as V2[] | undefined;
  const band = path ? null : bandTrack(obj.from as V2, obj.to as V2, cx);
  const track: Track = band ?? loopTrack(path!, obj.width as number, cx);
  const { length, width } = track;
  const inset = INSET * width;
  const cuts = (band ? obj.cuts : []) as Cut[];
  const about = band && cuts.length ? cuts[0].x - band.left : undefined;
  const { count, speed, free, seed } = obj;

  const gas = gasFor({
    count,
    length,
    width: width - 2 * inset,
    speed,
    meanFree: free,
    seed,
    ...(about !== undefined && { pairs: { about, delay: DELAY } }),
  });

  const runFrom = obj.run === undefined ? undefined : time.since(obj.run, scope);
  const driftFrom = obj.drift === undefined ? undefined : time.since(obj.drift, scope);
  const at = (t: number) => gasTime(t, runFrom, driftFrom, obj.push * speed);
  const now = at(time.now);
  const unit = Math.abs(cx.toX(1) - cx.toX(0));

  const gap =
    obj.gap !== undefined && track.ends && on(obj.open, scope, false) ? obj.gap : undefined;
  const hole = gap === undefined ? undefined : [track.ends![gap], track.ends![gap + 1]];

  const markFrom = obj.mark === undefined ? undefined : time.since(obj.mark, scope);
  const tinted = markFrom === undefined ? -1 : nearest(gas, track, at(markFrom), cx.W / 2, inset);

  const dots = [];
  if (on(obj.electrons, scope, true)) {
    for (let i = 0; i < gas.spec.count; i++) {
      const s = wrap(gas.along(i, now.tau) + now.shift, length);
      if (hole && s >= hole[0] && s <= hole[1]) continue;
      const [x, y] = track.place(s, inset + gas.across(i, now.tau));
      dots.push(
        <circle
          key={i}
          cx={x.toFixed(2)}
          cy={y.toFixed(2)}
          r={i === tinted ? obj.r * 1.2 : obj.r}
          fill={i === tinted ? 'var(--color-primary-500)' : 'var(--scene-charge)'}
        />
      );
    }
    const top = dots.findIndex((d) => d.key === String(tinted));
    if (top >= 0) dots.push(...dots.splice(top, 1));
  }

  return (
    <g data-gas={obj.id}>
      {band ? (
        <Band box={band.box} pitch={obj.lattice * unit} />
      ) : (
        <Tube path={path!} thick={width * unit} gap={gap} cx={cx} />
      )}
      <g>{dots}</g>
      {band &&
        cuts.map((cut) => {
          if (!on(cut.show, scope, true)) return null;
          const x = cx.toX(cut.x);
          const { box } = band;
          const counting = cut.count === undefined ? undefined : time.since(cut.count, scope);
          return (
            <g key={cut.id} data-cut={cut.id}>
              <line
                x1={x}
                x2={x}
                y1={box.top - OVERHANG}
                y2={box.top + box.height + OVERHANG}
                stroke="var(--color-neutral-700)"
                strokeWidth={3}
                strokeDasharray="14 12"
              />
              {counting !== undefined && (
                <Count
                  x={x}
                  y={box.top + box.height + 0.373 * box.height}
                  size={0.5 * box.height}
                  value={crossings(gas, cut.x - band.left, at(counting), now)}
                />
              )}
            </g>
          );
        })}
    </g>
  );
}
