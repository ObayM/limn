'use client';
import React, { useRef, useState, useEffect } from 'react';
import { useScene } from '@/engine/runtime/SceneProvider';
import { evalNumber, evalBool, alphaOf, drawOf, interpolate } from '@/engine/runtime/eval';
import { expandObjects } from '@/engine/runtime/expand';
import { applyDrag3, worldDelta3, type Drag3 } from '@/engine/runtime/drag';
import { space3Primitives } from './registry3';
import { contextual } from './context';
import { useHoveredRole, attentionOf, groupAttr, Surround } from './attention';
import { arcFrame } from './primitives3/Arc3';
import { placeOf } from './primitives3/Label3';
import { axisLetterOffsets, type LabelAnchor } from './axisLetters';
import {
  AXIS_LINE,
  AXIS_LABEL,
  LABEL_HALO,
  AXIS_LABEL_SIZE,
  AXIS_LABEL_WEIGHT,
  SCENE_FONT,
} from '@/engine/colors';
import { spaceCoords3, axisTicks3 } from './coords3';
import { toDataCoords } from './coords';
import { objectKeys } from './keys';
import type { SceneIR, Scope } from '@/engine/ir/types';
import type { Coord3 } from './types';
import { useMathNotation, useSceneText } from '@/engine/artex/context';
import { useLook } from '@/engine/look';
import { flatPrimitives3 } from './flat/registry';
import { flatHeight } from './flat/frame';
import { farFade } from './flat/faces';
import { markCentre } from './flat/space';
import { readoutOf } from './flat/readout';
import { useTurn } from './flat/turn';
import { AXIS_NAMES } from '@/engine/artex/sceneText';

const DEFAULT_W = 640;
const ASPECT = 0.72;
const MAX_H = 460;
const MIN_H = 240;
const ABS_MIN_H = 170;
const VIEWPORT_SHARE = 0.42;

const DEFAULT_CAMERA: [number, number] = [55, 26];

const round3 = (v: number) => Math.round(v * 1e3) / 1e3;

// world coordinates a 3d object occupies, used only to sort it back to front
function depthOf(obj: Record<string, any>, scope: any, cx: Coord3): number {
  const at = (x: unknown, y: unknown, z: unknown) =>
    cx.project3(
      evalNumber(x as never, scope),
      evalNumber(y as never, scope),
      evalNumber(z as never, scope)
    )[2];
  switch (obj.type) {
    case 'label3':
      return obj.fixed ? Infinity : at(obj.x, obj.y, obj.z);
    case 'point3':
    case 'ball3':
      return at(obj.x, obj.y, obj.z);
    case 'arc3': {
      const f = arcFrame(obj, scope);
      return f ? cx.project3(...f.at(f.theta / 2, f.r))[2] : 0;
    }
    case 'segment3':
      return (at(obj.x1, obj.y1, obj.z1) + at(obj.x2, obj.y2, obj.z2)) / 2;
    case 'plane3':
      return at(obj.through[0], obj.through[1], obj.through[2]);
    case 'polygon3': {
      const ds = obj.points.map((p: unknown[]) => at(p[0], p[1], p[2]));
      return ds.reduce((a: number, b: number) => a + b, 0) / (ds.length || 1);
    }
    default:
      return 0;
  }
}

export default function Space3Renderer({ ir, revealed }: { ir: SceneIR; revealed?: boolean }) {
  const { scope, set, attention } = useScene();
  const wrapRef = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const hoveredRole = useHoveredRole(svgRef);
  const look = useLook();
  const turn = useTurn(ir);
  const [measuredW, setMeasuredW] = useState<number | null>(null);
  const [roomH, setRoomH] = useState<number | null>(null);

  useEffect(() => {
    const el = wrapRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const measure = () => setRoomH(Math.round(window.innerHeight * VIEWPORT_SHARE));
    const ro = new ResizeObserver((entries) => {
      const w = entries[0]?.contentRect.width;
      if (w) setMeasuredW(w);
      measure();
    });
    ro.observe(el);
    measure();
    window.addEventListener('resize', measure);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, []);

  const W = Math.max(240, Math.round(measuredW ?? DEFAULT_W));
  const H = look
    ? flatHeight(ir.space, W)
    : Math.max(
        ABS_MIN_H,
        Math.min(Math.max(MIN_H, Math.min(Math.round(W * ASPECT), MAX_H)), roomH ?? MAX_H)
      );

  const { xDomain, yDomain, zDomain, camera } = ir.space;
  if (!yDomain || !zDomain) return null;

  const az = camera ? evalNumber(camera[0], scope) : DEFAULT_CAMERA[0];
  const el = camera ? evalNumber(camera[1], scope) : DEFAULT_CAMERA[1];
  const cx = spaceCoords3(
    xDomain,
    yDomain,
    zDomain,
    W,
    H,
    Number.isFinite(az) ? az : DEFAULT_CAMERA[0],
    Number.isFinite(el) ? el : DEFAULT_CAMERA[1]
  );

  const startDrag = (obj: Point3Like) => (e: React.PointerEvent) => {
    const drag = obj.draggable;
    const svg = svgRef.current;
    if (!drag || !svg) return;
    e.preventDefault();
    const at = whereIs(obj, scope);
    const start = startOf(drag, scope);
    const [qx, qy] = toDataCoords(svg, e.clientX, e.clientY, cx);
    const move = (ev: PointerEvent) => {
      const [mx, my] = toDataCoords(svg, ev.clientX, ev.clientY, cx);
      const delta = worldDelta3(cx.project3, at, drag.axis, [mx - qx, my - qy]);
      if (!delta) return;
      const patch = applyDrag3(drag, start, delta);
      for (const key in patch) set(key, patch[key]);
    };
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
  };

  const keyDrag = (obj: Point3Like) => (e: React.KeyboardEvent) => {
    const drag = obj.draggable;
    const dir = ARROWS[e.key];
    if (!drag || !dir) return;
    e.preventDefault();
    const fast = e.shiftKey ? 5 : 1;
    const steps = keySteps3(drag, cx);
    const delta = drag.axis.length === 2 ? dir : [dir[0] || dir[1]];
    const patch = applyDrag3(
      drag,
      startOf(drag, scope),
      delta.map((d, i) => d * steps[i] * fast)
    );
    for (const key in patch) set(key, patch[key]);
  };

  const visible = expandObjects(ir.objects as never, scope).filter(
    (o: Record<string, any>) =>
      (o.phase !== 'reveal' || revealed) && (!o.visibleIf || evalBool(o.visibleIf, scope))
  );
  const keys = objectKeys(visible);
  const anchors: LabelAnchor[] = visible.flatMap((o: Record<string, any>) => {
    if (o.type !== 'label3') return [];
    const alpha = alphaOf(o, scope);
    if (alpha !== null && alpha < 0.01) return [];
    const [x, y, anchor] = placeOf(o, scope, cx);
    if (![x, y].every(Number.isFinite)) return [];
    const raw = interpolate(o.text, scope);
    const text = o.tex ? raw.replace(/\\[a-zA-Z]+|[${}]/g, '') : raw;
    return [{ x, y, text, size: o.fontSize ?? (o.tex ? 16 : 13), anchor }];
  });
  const painted = visible
    .map((o: Record<string, any>, i: number) => ({ o, i, d: depthOf(o, scope, cx) }))
    .sort((a, b) => a.d - b.d || a.i - b.i);

  if (look) markCentre(cx, visible, scope);
  const primitives = look ? flatPrimitives3 : space3Primitives;
  const readout = look && readoutOf(ir.objects)?.id;
  const fade = farFade(painted.filter(({ o }) => o.type === 'polygon3').map(({ d }) => d));
  const axes = ir.space.axes !== false && (
    <Axes3 cx={cx} numbered={ir.space.grid === true} labels={anchors} />
  );

  return (
    <div ref={wrapRef} className="w-full">
      <svg
        ref={svgRef}
        viewBox={`0 0 ${W} ${H}`}
        role="img"
        aria-label={ir.space.alt}
        data-space3
        className="w-full select-none"
        style={{ touchAction: look ? 'pan-y' : 'none' }}
        onPointerDown={look ? turn : undefined}
      >
        {look ? <g className="look-axes">{axes}</g> : axes}
        {visible.flatMap((o: Record<string, any>, i: number) => {
          const ghost = o.ghost;
          const Prim = primitives[o.type];
          if (!ghost || !Prim) return [];
          const { draggable: _drag, ...still } = o;
          return ghost.values.map((v: number) => (
            <g key={`ghost-${keys[i]}-${v}`} data-ghost opacity={0.28} pointerEvents="none">
              <Prim obj={still} scope={{ ...scope, [ghost.param]: v }} cx={cx} />
            </g>
          ));
        })}
        {painted.map(({ o, i, d }) => {
          const Prim = primitives[o.type];
          if (!Prim) return null;
          const alpha = alphaOf(o, scope);
          if (alpha !== null && alpha < 0.01) return null;
          if (o.draw !== undefined && drawOf(o, scope) <= 0) return null;
          return (
            <g
              key={keys[i]}
              className="scene-obj"
              data-obj={o.id}
              data-group={groupAttr(o)}
              data-attention={attentionOf(o, attention, hoveredRole)}
              opacity={
                look && o.type === 'polygon3'
                  ? (alpha ?? 1) * fade(d)
                  : alpha === null || alpha > 0.99
                    ? undefined
                    : alpha
              }
              pointerEvents={o.draggable ? undefined : 'none'}
            >
              <Prim
                obj={
                  look
                    ? { ...o, readout: readout !== undefined && o.id === readout }
                    : contextual(o)
                }
                scope={scope}
                cx={cx}
                startDrag={startDrag}
                keyDrag={keyDrag}
              />
            </g>
          );
        })}
        {attention.surround?.map((id) => (
          <Surround key={`surround-${id}`} id={id} svgRef={svgRef} />
        ))}
      </svg>
    </div>
  );
}

type Point3Like = { x: unknown; y: unknown; z: unknown; draggable?: Drag3 };

const ARROWS: Record<string, [number, number]> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, 1],
  ArrowDown: [0, -1],
};

function whereIs(obj: Point3Like, scope: Scope): [number, number, number] {
  const at = (v: unknown) => evalNumber(v as never, scope);
  return [at(obj.x), at(obj.y), at(obj.z)];
}

function startOf(drag: Drag3, scope: Scope): Record<string, number> {
  const out: Record<string, number> = { [drag.bind]: Number(scope[drag.bind] ?? 0) };
  if (drag.bind2) out[drag.bind2] = Number(scope[drag.bind2] ?? 0);
  return out;
}

function keySteps3(drag: Drag3, cx: Coord3): number[] {
  const { snap } = drag;
  if (snap === 'grid') return [1, 1];
  if (Array.isArray(snap)) return snap;
  if (typeof snap === 'number') return [snap, snap];
  const domains = { x: cx.xDomain, y: cx.yDomain, z: cx.zDomain };
  return [...drag.axis].map((k) => {
    const [lo, hi] = domains[k as 'x' | 'y' | 'z'];
    return (hi - lo) / 40;
  });
}

function Axes3({ cx, numbered, labels }: { cx: Coord3; numbered: boolean; labels: LabelAnchor[] }) {
  const arabic = useMathNotation() === 'ar';
  const axes: { to: [number, number, number]; from: [number, number, number]; name: string }[] = [
    { from: [cx.xDomain[0], 0, 0], to: [cx.xDomain[1], 0, 0], name: 'x' },
    { from: [0, cx.yDomain[0], 0], to: [0, cx.yDomain[1], 0], name: 'y' },
    { from: [0, 0, cx.zDomain[0]], to: [0, 0, cx.zDomain[1]], name: 'z' },
  ];
  const anchored = axes.map(({ from, to }) => {
    const [ax, ay] = cx.project3(...from);
    const [bx, by] = cx.project3(...to);
    const angle = Math.atan2(by - ay, bx - ax);
    return { x: bx + 12 * Math.cos(angle), y: by + 12 * Math.sin(angle), angle };
  });
  const gives = axisLetterOffsets(anchored, labels, cx);
  const letters = anchored.map(({ x, y }, i): [number, number] => [
    x + gives[i][0],
    y + gives[i][1],
  ]);

  return (
    <g>
      {axes.map(({ from, to, name }, i) => {
        const [ax, ay] = cx.project3(...from);
        const [bx, by] = cx.project3(...to);
        if (![ax, ay, bx, by].every(Number.isFinite)) return null;
        const angle = Math.round(Math.atan2(by - ay, bx - ax) * 1e6) / 1e6;
        const head = 9;
        const spread = Math.PI / 8;
        return (
          <g key={name}>
            <line x1={ax} y1={ay} x2={bx} y2={by} stroke={AXIS_LINE} strokeWidth={1.5} />
            <polygon
              points={[
                `${bx},${by}`,
                `${round3(bx - head * Math.cos(angle - spread))},${round3(by - head * Math.sin(angle - spread))}`,
                `${round3(bx - head * Math.cos(angle + spread))},${round3(by - head * Math.sin(angle + spread))}`,
              ].join(' ')}
              fill={AXIS_LINE}
            />
            <text
              x={Math.round((bx + 12 * Math.cos(angle) + gives[i][0]) * 1e3) / 1e3}
              y={Math.round((by + 12 * Math.sin(angle) + gives[i][1] + 4) * 1e3) / 1e3}
              direction="ltr"
              textAnchor="middle"
              fontSize={AXIS_LABEL_SIZE}
              fontWeight={700}
              fill={AXIS_LABEL}
              stroke={LABEL_HALO}
              strokeWidth={3}
              paintOrder="stroke"
            >
              {arabic ? AXIS_NAMES[name] : name}
            </text>
            <Ticks
              cx={cx}
              axis={name}
              angle={angle}
              unitPx={Math.hypot(bx - ax, by - ay) / (to[i] - from[i])}
              numbered={numbered}
              letters={letters}
            />
          </g>
        );
      })}
    </g>
  );
}

const NUMBER_OFFSET = 12;
const LETTER_ROOM = 18;

// unit marks along each axis: without them a projected axis gives no sense of scale
function Ticks({
  cx,
  axis,
  angle,
  unitPx,
  numbered,
  letters,
}: {
  cx: Coord3;
  axis: string;
  angle: number;
  unitPx: number;
  numbered: boolean;
  letters: [number, number][];
}) {
  const sceneText = useSceneText();
  const domain = axis === 'x' ? cx.xDomain : axis === 'y' ? cx.yDomain : cx.zDomain;
  const { marks, labels } = axisTicks3(domain, unitPx);
  const [nx, ny] = [-Math.sin(angle), Math.cos(angle)];
  const side = 2 * ny - nx >= 0 ? 1 : -1;
  const at = (v: number): [number, number, number] =>
    axis === 'x' ? [v, 0, 0] : axis === 'y' ? [0, v, 0] : [0, 0, v];

  return (
    <g>
      {marks.map((v) => {
        const [px, py] = cx.project3(...at(v));
        if (![px, py].every(Number.isFinite)) return null;
        return <circle key={v} cx={px} cy={py} r={2} fill={AXIS_LINE} />;
      })}
      {numbered &&
        labels.map((v) => {
          const [px, py] = cx.project3(...at(v));
          const x = round3(px + side * NUMBER_OFFSET * nx);
          const y = round3(py + side * NUMBER_OFFSET * ny);
          if (![x, y].every(Number.isFinite)) return null;
          if (letters.some(([lx, ly]) => Math.hypot(x - lx, y - ly) < LETTER_ROOM)) return null;
          return (
            <text
              key={`n${v}`}
              x={x}
              y={y}
              textAnchor="middle"
              dominantBaseline="central"
              fontSize={AXIS_LABEL_SIZE}
              fontWeight={AXIS_LABEL_WEIGHT}
              fill={AXIS_LABEL}
              stroke={LABEL_HALO}
              strokeWidth={3}
              paintOrder="stroke"
              style={{ fontVariantNumeric: 'tabular-nums', fontFamily: SCENE_FONT }}
            >
              {sceneText(String(v))}
            </text>
          );
        })}
    </g>
  );
}
