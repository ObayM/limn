'use client';
import React, { Fragment, useMemo, useRef, useState, useEffect, useLayoutEffect } from 'react';
import { useScene } from '@/engine/runtime/SceneProvider';
import { evalNumber, evalBool, alphaOf, drawOf } from '@/engine/runtime/eval';
import { applyDrag, type Draggable } from '@/engine/runtime/drag';
import { expandObjects } from '@/engine/runtime/expand';
import { svgPrimitives } from './registry';
import { useHoveredRole, attentionOf, groupAttr, Surround } from './attention';
import { contextual } from './context';
import { objectKeys } from './keys';
import { layoutLabels } from './labelLayout';
import AxisTitle from './AxisTitle';
import {
  resolveColor,
  GRID_LINE,
  AXIS_LINE,
  AXIS_LABEL,
  LABEL_HALO,
  AXIS_LABEL_SIZE,
  AXIS_LABEL_WEIGHT,
  SCENE_FONT,
} from '@/engine/colors';
import { toDataCoords, planeCoords, PLOT_PAD } from './coords';
import {
  centerCursor,
  moveCursor,
  isCommitKey,
  type Cursor,
} from '@/engine/runtime/keyboardCursor';
import InputLayer, { type InputLayerConfig } from './InputLayer';
import KeyboardCrosshair from './KeyboardCrosshair';
import { OVERLAYS } from './overlays';
import type { SceneIR, Scope } from '@/engine/ir/types';
import type { CoordSystem } from './types';
import { useSceneText } from '@/engine/artex/context';
import { isPart } from '@/engine/circuit/parts';
import { useLook } from '@/engine/look';
import { flatPrimitives } from './flat/registry';
import { FlatAxes, flatFrame, flatHeight } from './flat/frame';
import { fitContent } from './flat/fit';
import { CircuitLayers } from './flat/circuit';
import { markFaces } from './flat/faces';
import { readoutOf } from './flat/readout';

const DEFAULT_W = 640;
const ASPECT = 0.6;
const MAX_H = 460;
const MIN_H = 220;

const ABS_MIN_H = 150;
const FIT_MIN_H = 96;
const VIEWPORT_SHARE = 0.42;
const TICKS_LEFT = 28;
const TICKS_BOTTOM = 28;
const CHART_TOP = 42;
const TICK_ROW = 14;
const TICK_CHAR = 7;

const DEFAULT_TAP_LABEL =
  'Tap the diagram to answer, or use the arrow keys to move the crosshair and Enter to drop it. Hold shift to move faster.';

export default function SvgRenderer({
  ir,
  onTap,
  marker,
  revealed,
  inputLayer,
  layer,
  tapLabel = DEFAULT_TAP_LABEL,
  frame,
}: {
  ir: SceneIR;
  onTap?: (x: number, y: number) => void;
  marker?: { x: number; y: number; correct?: boolean };
  revealed?: boolean;
  inputLayer?: InputLayerConfig;
  layer?: (cx: CoordSystem) => React.ReactNode;
  tapLabel?: string;
  frame?: [number, number];
}) {
  const { scope, set, attention, traces } = useScene();
  const sceneText = useSceneText();
  const look = useLook();
  const svgRef = useRef<SVGSVGElement>(null);
  const hoveredRole = useHoveredRole(svgRef);
  const wrapRef = useRef<HTMLDivElement>(null);

  const [measuredW, setMeasuredW] = useState<number | null>(null);
  const [roomH, setRoomH] = useState<number | null>(null);
  const [keyCursor, setKeyCursor] = useState<Cursor | null>(null);
  const drawOverlays = OVERLAYS.map((use) => use(ir));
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

  const W = frame?.[0] ?? Math.max(240, Math.round(measuredW ?? DEFAULT_W));
  const fitted = useMemo(() => (look && !frame ? fitContent(ir, W) : null), [ir, W, look, frame]);
  const H =
    frame?.[1] ??
    (look
      ? flatHeight(fitted ? { ...ir.space, xDomain: fitted.x, yDomain: fitted.y } : ir.space, W)
      : ir.space.fitHeight
        ? domainHeight(ir.space, W, roomH)
        : Math.max(
            ABS_MIN_H,
            Math.min(Math.max(MIN_H, Math.min(Math.round(W * ASPECT), MAX_H)), roomH ?? MAX_H)
          ));

  useLayoutEffect(() => {
    if (svgRef.current) layoutLabels(svgRef.current, W, H);
  });

  if (!ir.space.yDomain) return null; // plane scenes must have yDomain
  const xDomain = fitted?.x ?? liveDomain(ir.space.xView, ir.space.xDomain, scope);
  const yDomain = fitted?.y ?? liveDomain(ir.space.yView, ir.space.yDomain, scope);
  const [xMin, xMax] = xDomain;
  const [yMin, yMax] = yDomain;
  const { xTicks, xAxis, yAxis } = ir.space;
  const chart = Boolean(ir.space.chart || xTicks);
  const stepX = niceStep(xMax - xMin, clamp(Math.floor(W / 120), 3, 8));
  const stepY = niceStep(yMax - yMin, clamp(Math.floor(H / 90), 2, 6));
  const widestY = Math.max(...stops(yMin, yMax, stepY).map((t) => fmt(t, stepY).length));
  const yGutter = Math.max(TICKS_LEFT, Math.ceil(widestY * TICK_CHAR) + 14);
  const slot = (W - yGutter - PLOT_PAD) / (xMax - xMin);
  const tickRows = xTicks?.some((t) => t.label.length * TICK_CHAR > slot - 6) ? 2 : 1;
  const tickRoom = TICKS_BOTTOM + (tickRows - 1) * TICK_ROW + (xAxis ? TICK_ROW + 4 : 0);
  const tickText = (label: string) => {
    const most = Math.max(2, Math.floor((tickRows * slot - 6) / TICK_CHAR));
    return label.length > most ? `${label.slice(0, most - 1)}…` : label;
  };

  const flat = look && !frame ? flatFrame(ir.space, xDomain, yDomain, W, H) : null;
  const plain = planeCoords(
    xDomain,
    yDomain,
    W,
    H,
    ir.space.aspect,
    frame ? 0 : PLOT_PAD,
    chart ? yGutter : undefined,
    chart ? tickRoom : undefined,
    chart && yAxis ? CHART_TOP : undefined
  );
  const cx: CoordSystem = flat?.cx ?? (look ? { ...plain, round: true } : plain);
  const plotLeft = chart ? yGutter : PLOT_PAD;
  const plotTop = chart && yAxis ? CHART_TOP : PLOT_PAD;
  const plotBottom = H - (chart ? tickRoom : PLOT_PAD);

  const expanded = expandObjects(ir.objects, scope);
  const objects = look ? (markFaces(expanded, scope, cx, look.theme) as typeof expanded) : expanded;
  const primitives = look ? flatPrimitives : svgPrimitives;
  const readout = look && readoutOf(ir.objects)?.id;
  const overlays = drawOverlays.map((draw) => draw(cx));
  const keys = objectKeys(objects);

  // grab point positions so a "line through: <id>" can latch onto them
  const points: Record<string, { x: number; y: number }> = {};
  for (const o of objects) {
    if (o.type === 'point') points[o.id] = { x: evalNumber(o.x, scope), y: evalNumber(o.y, scope) };
  }

  const grabbed = (obj: SceneObjectLike, svg: SVGSVGElement, e: React.PointerEvent) => {
    const [x, y] = toDataCoords(svg, e.clientX, e.clientY, cx);
    return [x - evalNumber(obj.x as never, scope), y - evalNumber(obj.y as never, scope)];
  };

  const startDrag = (obj: SceneObjectLike) => (e: React.PointerEvent) => {
    if (!obj.draggable) return;
    e.preventDefault();
    const draggable = obj.draggable;
    const held = look && svgRef.current ? grabbed(obj, svgRef.current, e) : [0, 0];
    const move = (ev: PointerEvent) => {
      const svg = svgRef.current;
      if (!svg) return;
      const [dataX, dataY] = toDataCoords(svg, ev.clientX, ev.clientY, cx);
      const patch = applyDrag(draggable, dataX - held[0], dataY - held[1], ir, scope);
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

  const keyDrag = (obj: SceneObjectLike) => (e: React.KeyboardEvent) => {
    const d = obj.draggable;
    const dir = ARROWS[e.key];
    if (!d || !dir) return;
    e.preventDefault();
    const fast = e.shiftKey ? 5 : 1;
    if (d.along) {
      const ref = ir.objects.find((o) => o.id === d.along!.ref);
      const cur = Number(scope[d.bind] ?? 0);
      const sign = dir[0] || dir[1];
      if (ref?.type === 'circle') {
        const a = cur + (Math.PI / 36) * fast * sign;
        set(d.bind, ((((a + Math.PI) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI)) - Math.PI);
      } else {
        set(d.bind, Math.max(0, Math.min(1, cur + 0.05 * fast * sign)));
      }
      return;
    }
    const [sx, sy] = keySteps(d.snap, [xMin, xMax], [yMin, yMax]);
    const px = evalNumber(obj.x as never, scope);
    const py = evalNumber(obj.y as never, scope);
    const patch = applyDrag(d, px + dir[0] * sx * fast, py + dir[1] * sy * fast, ir, scope);
    for (const key in patch) set(key, patch[key]);
  };

  const handleTap = (e: { clientX: number; clientY: number }) => {
    const svg = svgRef.current;
    if (!svg || !onTap) return;
    const [dataX, dataY] = toDataCoords(svg, e.clientX, e.clientY, cx);
    onTap(dataX, dataY);
    setKeyCursor(null);
  };

  const handleTapKey = (e: React.KeyboardEvent<SVGRectElement>) => {
    if (!onTap) return;
    const here = keyCursor ?? centerCursor([xMin, xMax], [yMin, yMax]);
    if (isCommitKey(e.key)) {
      e.preventDefault();
      setKeyCursor(here);
      onTap(here.x, here.y);
      return;
    }
    const next = moveCursor(here, e.key, [xMin, xMax], [yMin, yMax], e.shiftKey);
    if (!next) return;
    e.preventDefault();
    setKeyCursor(next);
  };

  const axisXpx = cx.toX(clamp(0, xMin, xMax));
  const axisYpx = cx.toY(clamp(0, yMin, yMax));
  const xTitleAbove = axisYpx - PLOT_PAD >= 24;
  const yTitleRight = axisXpx < W - PLOT_PAD - 80;
  const titleWidth = (t: { name?: string; unit?: string }) =>
    ((t.name?.length ?? 0) + (t.unit ? t.unit.length + 3 : 0)) * 8.6 + 8;

  const grid: React.ReactNode[] = [];
  const ticks: React.ReactNode[] = [];
  if (ir.space.grid || chart) {
    const xLabelY = chart
      ? plotBottom + 17
      : axisYpx <= H - PLOT_PAD - 22
        ? axisYpx + 17
        : axisYpx - 10;
    const yLabelRight = !chart && axisXpx <= PLOT_PAD + 22;
    const xClear =
      !chart && xAxis && xLabelY < axisYpx === xTitleAbove
        ? W - PLOT_PAD - 4 - titleWidth(xAxis) - 12
        : Infinity;
    const yClear = !chart && yAxis && yLabelRight === yTitleRight ? PLOT_PAD + 28 : -Infinity;
    const yLabelX = chart ? plotLeft - 9 : yLabelRight ? axisXpx + 9 : axisXpx - 9;
    const yLabelAnchor = yLabelRight ? 'start' : 'end';
    const numbered = (t: number, step: number) => chart || Math.abs(t) > step * 1e-6;
    for (
      let t = Math.ceil(xMin / stepX) * stepX, k = 0;
      !xTicks && t <= xMax + 1e-9;
      t += stepX, k++
    ) {
      const X = cx.toX(t);
      if (ir.space.grid)
        grid.push(
          <line key={`gx${k}`} x1={X} y1={plotTop} x2={X} y2={plotBottom} stroke={GRID_LINE} />
        );
      if (numbered(t, stepX) && X <= xClear)
        ticks.push(
          <text
            key={`tx${k}`}
            x={X}
            y={xLabelY}
            textAnchor="middle"
            fontSize={AXIS_LABEL_SIZE}
            fontWeight={AXIS_LABEL_WEIGHT}
            fill={AXIS_LABEL}
            stroke={LABEL_HALO}
            strokeWidth={3}
            paintOrder="stroke"
            style={{ fontVariantNumeric: 'tabular-nums', fontFamily: SCENE_FONT }}
          >
            {sceneText(fmt(t, stepX))}
          </text>
        );
    }
    for (let t = Math.ceil(yMin / stepY) * stepY, k = 0; t <= yMax + 1e-9; t += stepY, k++) {
      const Y = cx.toY(t);
      if (ir.space.grid)
        grid.push(
          <line key={`gy${k}`} x1={plotLeft} y1={Y} x2={W - PLOT_PAD} y2={Y} stroke={GRID_LINE} />
        );
      if (numbered(t, stepY) && Y >= yClear)
        ticks.push(
          <text
            key={`ty${k}`}
            x={yLabelX}
            y={Y}
            textAnchor={yLabelAnchor}
            dominantBaseline="central"
            fontSize={AXIS_LABEL_SIZE}
            fontWeight={AXIS_LABEL_WEIGHT}
            fill={AXIS_LABEL}
            stroke={LABEL_HALO}
            strokeWidth={3}
            paintOrder="stroke"
            style={{ fontVariantNumeric: 'tabular-nums', fontFamily: SCENE_FONT }}
          >
            {sceneText(fmt(t, stepY))}
          </text>
        );
    }
  }

  xTicks?.forEach(({ x, label }, k) =>
    ticks.push(
      <text
        key={`cx${k}`}
        x={cx.toX(x)}
        y={cx.toY(yMin) + 17 + (k % tickRows) * TICK_ROW}
        textAnchor="middle"
        fontSize={AXIS_LABEL_SIZE}
        fontWeight={AXIS_LABEL_WEIGHT}
        fill={AXIS_LABEL}
        style={{ fontFamily: SCENE_FONT }}
      >
        {sceneText(tickText(label))}
      </text>
    )
  );

  const titles: React.ReactNode[] = [];
  if (xAxis)
    titles.push(
      chart ? (
        <AxisTitle
          key="xt"
          title={xAxis}
          x={(plotLeft + W - PLOT_PAD) / 2}
          y={H - 6}
          anchor="middle"
        />
      ) : (
        <AxisTitle
          key="xt"
          title={xAxis}
          x={W - PLOT_PAD - 4}
          y={xTitleAbove ? axisYpx - 10 : axisYpx + 24}
          anchor="end"
        />
      )
    );
  if (yAxis)
    titles.push(
      chart ? (
        <AxisTitle
          key="yt"
          title={yAxis}
          x={8}
          y={PLOT_PAD - 6}
          anchor="start"
          baseline="hanging"
        />
      ) : (
        <AxisTitle
          key="yt"
          title={yAxis}
          x={yTitleRight ? axisXpx + 12 : axisXpx - 12}
          y={PLOT_PAD - 2}
          anchor={yTitleRight ? 'start' : 'end'}
          baseline="hanging"
        />
      )
    );

  const axes: React.ReactNode[] = [];
  if (ir.space.axes !== false) {
    if (chart || (xMin <= 0 && xMax >= 0))
      axes.push(
        <line
          key="ay"
          x1={axisXpx}
          y1={plotBottom}
          x2={axisXpx}
          y2={plotTop}
          stroke={AXIS_LINE}
          strokeWidth={1.5}
          markerEnd="url(#limn-axis-arrow)"
        />
      );
    if (chart || (yMin <= 0 && yMax >= 0))
      axes.push(
        <line
          key="ax"
          x1={plotLeft}
          y1={axisYpx}
          x2={W - PLOT_PAD}
          y2={axisYpx}
          stroke={AXIS_LINE}
          strokeWidth={1.5}
          markerEnd="url(#limn-axis-arrow)"
        />
      );
  }

  return (
    <div ref={wrapRef} className="w-full">
      <svg
        ref={svgRef}
        viewBox={`0 0 ${W} ${H}`}
        role={ir.space.alt ? 'group' : undefined}
        aria-label={ir.space.alt}
        className="w-full select-none [&_[role=application]:focus-visible]:outline-2 [&_[role=application]:focus-visible]:outline-offset-[-3px] [&_[role=application]:focus-visible]:outline-primary-500"
        style={{
          touchAction: look && (!inputLayer || inputLayer.mode === 'points') ? 'pan-y' : 'none',
          ...(frame && { overflow: 'visible' }),
        }}
      >
        <defs>
          <marker
            id="limn-axis-arrow"
            markerUnits="userSpaceOnUse"
            markerWidth={12}
            markerHeight={12}
            refX={10}
            refY={6}
            orient="auto"
          >
            <polygon points="2,2 10,6 2,10" fill={AXIS_LINE} />
          </marker>
        </defs>
        {flat ? <FlatAxes {...flat.drawn} /> : grid}
        {look ? (
          <CircuitLayers
            parts={objects.filter(isPart).filter((o) => isShown(o, scope, revealed))}
            scope={scope}
            cx={cx}
            attend={(o) => attentionOf(o, attention, hoveredRole)}
          />
        ) : (
          axes
        )}
        {!flat && ticks}
        {!flat && titles}
        {onTap && (
          <rect
            x={0}
            y={0}
            width={W}
            height={H}
            fill="transparent"
            style={{ cursor: 'crosshair' }}
            tabIndex={0}
            role="application"
            aria-label={tapLabel}
            {...(look ? { onClick: handleTap } : { onPointerDown: handleTap })}
            onKeyDown={handleTapKey}
          />
        )}
        {overlays.map((o, i) => o.under && <Fragment key={i}>{o.under}</Fragment>)}
        {Object.entries(traces).map(([id, path]) => {
          const owner = objects.find((o) => o.id === id);
          if (!owner || path.length < 2) return null;
          return (
            <polyline
              key={`trace-${id}`}
              points={path.map(([x, y]) => `${cx.toX(x)},${cx.toY(y)}`).join(' ')}
              fill="none"
              stroke={resolveColor(owner.color)}
              strokeOpacity={0.45}
              strokeWidth={2}
              strokeLinejoin="round"
              strokeLinecap="round"
              pointerEvents="none"
            />
          );
        })}
        {objects.flatMap((obj, i) => {
          const ghost = obj.ghost;
          if (!ghost || (obj.phase === 'reveal' && !revealed)) return [];
          const Prim = primitives[obj.type];
          if (!Prim) return [];
          const { draggable: _drag, ...still } = obj as typeof obj & { draggable?: unknown };
          return ghost.values.map((v: number) => (
            <g key={`ghost-${keys[i]}-${v}`} data-ghost opacity={0.28} pointerEvents="none">
              <Prim
                obj={still}
                scope={{ ...scope, [ghost.param]: v }}
                cx={cx}
                points={points}
                startDrag={startDrag}
              />
            </g>
          ));
        })}
        {objects.map((obj, i) => {
          if (!isShown(obj, scope, revealed)) return null;
          const Prim = primitives[obj.type];
          if (!Prim) return null;
          const alpha = alphaOf(obj, scope);
          const absent = alpha !== null && alpha < 0.01;
          const drop = 'drop' in obj ? obj.drop : undefined;
          if (absent && drop === undefined) return null;
          const drawn = obj.draw === undefined ? 1 : drawOf(obj, scope);
          if (drawn <= 0) return null;
          const fade = FADES.has(obj.type) ? drawn : 1;
          const shown = alpha === null ? fade : alpha * fade;
          const prim = (
            <Prim
              obj={
                look
                  ? { ...obj, readout: readout !== undefined && obj.id === readout }
                  : contextual(obj)
              }
              scope={scope}
              cx={cx}
              points={points}
              startDrag={startDrag}
              keyDrag={keyDrag}
            />
          );
          return (
            <g
              key={keys[i]}
              className="scene-obj"
              data-obj={obj.id}
              data-group={groupAttr(obj)}
              data-attention={attentionOf(obj, attention, hoveredRole)}
              data-absent={absent ? '' : undefined}
              opacity={shown > 0.99 ? undefined : shown}
              pointerEvents={onTap ? 'none' : undefined}
            >
              {drop === undefined ? (
                prim
              ) : (
                <g
                  className="scene-settle"
                  style={{
                    transform: absent
                      ? `translateY(${-Math.abs(cx.toY(drop) - cx.toY(0))}px)`
                      : 'none',
                  }}
                >
                  {prim}
                </g>
              )}
            </g>
          );
        })}
        {overlays.map((o, i) => o.over && <Fragment key={i}>{o.over}</Fragment>)}
        {attention.surround?.map((id) => (
          <Surround key={`surround-${id}`} id={id} svgRef={svgRef} />
        ))}
        {marker && (
          <g pointerEvents="none">
            <circle
              cx={cx.toX(marker.x)}
              cy={cx.toY(marker.y)}
              r={13}
              fill={resolveColor(
                marker.correct == null ? 'primary' : marker.correct ? 'success' : 'danger'
              )}
              opacity={0.16}
            />
            <circle
              cx={cx.toX(marker.x)}
              cy={cx.toY(marker.y)}
              r={7}
              fill={resolveColor(
                marker.correct == null ? 'primary' : marker.correct ? 'success' : 'danger'
              )}
              stroke={LABEL_HALO}
              strokeWidth={2.5}
            />
          </g>
        )}
        {keyCursor && !marker && <KeyboardCrosshair cx={cx} x={keyCursor.x} y={keyCursor.y} />}
        {inputLayer && <InputLayer cx={cx} svgRef={svgRef} {...inputLayer} />}
        {layer?.(cx)}
      </svg>
    </div>
  );
}

function isShown(
  obj: { phase?: string; visibleIf?: Parameters<typeof evalBool>[0] },
  scope: Scope,
  revealed?: boolean
) {
  return (obj.phase !== 'reveal' || revealed) && (!obj.visibleIf || evalBool(obj.visibleIf, scope));
}

function niceStep(range: number, target: number) {
  const raw = range / target;
  const pow = Math.pow(10, Math.floor(Math.log10(raw)));
  const n = raw / pow;
  return (n >= 5 ? 5 : n >= 2 ? 2 : 1) * pow;
}

function clamp(v: number, lo: number, hi: number) {
  return Math.max(lo, Math.min(hi, v));
}

function fmt(v: number, step: number) {
  return String(Number(v.toFixed(Math.min(12, Math.max(0, -Math.floor(Math.log10(step)) + 1)))));
}

function stops(lo: number, hi: number, step: number) {
  const out: number[] = [];
  for (let t = Math.ceil(lo / step) * step; t <= hi + 1e-9; t += step) out.push(t);
  return out;
}

function liveDomain(
  view: [unknown, unknown] | undefined,
  fallback: [number, number],
  scope: Scope
): [number, number] {
  if (!view) return fallback;
  const lo = evalNumber(view[0] as never, scope);
  const hi = evalNumber(view[1] as never, scope);
  return Number.isFinite(lo) && Number.isFinite(hi) && hi > lo ? [lo, hi] : fallback;
}

function domainHeight(space: SceneIR['space'], W: number, roomH: number | null) {
  const [x0, x1] = space.xDomain;
  const [y0, y1] = space.yDomain!;
  const fit = Math.round(((W - 2 * PLOT_PAD) * (y1 - y0)) / (x1 - x0) + 2 * PLOT_PAD);
  return Math.max(FIT_MIN_H, Math.min(fit, MAX_H, roomH ?? MAX_H));
}

const FADES = new Set(['point', 'label', 'image']);

type SceneObjectLike = { x?: unknown; y?: unknown; draggable?: Draggable };

const ARROWS: Record<string, [number, number]> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, 1],
  ArrowDown: [0, -1],
};

function keySteps(
  snap: Draggable['snap'],
  xDomain: [number, number],
  yDomain: [number, number]
): [number, number] {
  if (snap === 'grid') return [1, 1];
  if (Array.isArray(snap)) return [snap[0], snap[1]];
  if (typeof snap === 'number') return [snap, snap];
  return [(xDomain[1] - xDomain[0]) / 40, (yDomain[1] - yDomain[0]) / 40];
}
