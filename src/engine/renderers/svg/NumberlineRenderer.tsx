'use client';
import React, { useEffect, useRef, useState } from 'react';
import { useScene } from '@/engine/runtime/SceneProvider';
import { evalNumber, evalBool, interpolate, alphaOf, drawOf } from '@/engine/runtime/eval';
import { expandObjects } from '@/engine/runtime/expand';
import {
  resolveColor,
  dash,
  STROKE,
  AXIS_LINE,
  AXIS_LABEL,
  LABEL_HALO,
  GROUND,
} from '@/engine/colors';
import type { SceneIR, Scope } from '@/engine/ir/types';
import type { CoordSystem } from './types';
import { objectKeys } from './keys';
import { px as round } from './coords';
import Brace from './primitives/Brace';
import AxisTitle from './AxisTitle';
import { useHoveredRole, attentionOf, Surround } from './attention';
import { contextual, ink } from './context';
import type { InputLayerConfig } from './InputLayer';
import { useSceneText } from '@/engine/artex/context';
import { useLook } from '@/engine/look';
import { FlatAxes, flatHeight, flatLine } from './flat/frame';
import { Dot, Handle, handleKeys, radiusOf } from './flat/Dot';
import { labelSize } from './flat/labels';
import Name from './flat/Name';
import { readoutOf } from './flat/readout';
import { INK, LINE, dots } from './flat/skin';

const DEFAULT_W = 640;
const TALL = 120;
const PAD = 24;
const BAND = 8;
const HEAD = 14;
const JUMP_LIFT = 6;
const JUMP_MIN = 12;
const JUMP_MAX = 36;
const BRACE_LIFT = 12;

export default function NumberlineRenderer({
  ir,
  revealed,
}: {
  ir: SceneIR;
  onTap?: (x: number, y: number) => void;
  marker?: { x: number; y: number; correct?: boolean };
  revealed?: boolean;
  inputLayer?: InputLayerConfig;
}) {
  const { scope, set, attention } = useScene();
  const sceneText = useSceneText();
  const svgRef = useRef<SVGSVGElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const hoveredRole = useHoveredRole(svgRef);
  const look = useLook();
  const H = look ? flatHeight(ir.space, 0) : TALL;
  const Y_MID = H / 2;

  const [measuredW, setMeasuredW] = useState<number | null>(null);
  useEffect(() => {
    const el = wrapRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver((entries) => {
      const w = entries[0]?.contentRect.width;
      if (w) setMeasuredW(w);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const W = Math.max(240, Math.round(measuredW ?? DEFAULT_W));

  if (!ir.space.xDomain) return null;
  const [xMin, xMax] = ir.space.xDomain;

  const inner = W - 2 * PAD;
  const cx: CoordSystem = {
    toX: (x) => PAD + ((x - xMin) / (xMax - xMin)) * inner,
    toY: () => Y_MID,
    fromX: (px) => xMin + ((px - PAD) / inner) * (xMax - xMin),
    fromY: () => 0,
    W,
    H,
    xDomain: ir.space.xDomain,
    yDomain: [0, 1], // dummy for type compat
  };

  const niceStep = (range: number, target: number) => {
    const raw = range / target;
    const pow = Math.pow(10, Math.floor(Math.log10(raw)));
    const n = raw / pow;
    return (n >= 5 ? 5 : n >= 2 ? 2 : 1) * pow;
  };

  const fmt = (v: number) => String(Math.round(v * 1000) / 1000);

  const ticks: React.ReactNode[] = [];
  const step = niceStep(xMax - xMin, Math.max(3, Math.min(8, Math.floor(W / 120))));
  for (let t = Math.ceil(xMin / step) * step, k = 0; t <= xMax + 1e-9; t += step, k++) {
    const X = cx.toX(t);
    ticks.push(
      <g key={`tick${k}`}>
        <line x1={X} y1={Y_MID - 6} x2={X} y2={Y_MID + 6} stroke={AXIS_LINE} strokeWidth={1.5} />
        <text
          x={X}
          y={Y_MID + 20}
          textAnchor="middle"
          fontSize={11}
          fill={AXIS_LABEL}
          stroke={LABEL_HALO}
          strokeWidth={3}
          paintOrder="stroke"
        >
          {sceneText(fmt(t))}
        </text>
      </g>
    );
  }

  const startDrag = (bind: string) => (e: React.PointerEvent) => {
    e.preventDefault();
    const move = (ev: PointerEvent) => {
      const svg = svgRef.current;
      if (!svg) return;
      const rect = svg.getBoundingClientRect();
      const dataX = cx.fromX(((ev.clientX - rect.left) / rect.width) * W);
      set(bind, Math.min(xMax, Math.max(xMin, dataX)));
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

  const keyDrag = (bind: string, x: number) => (e: React.KeyboardEvent) => {
    const dir = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1 }[e.key];
    if (!dir) return;
    e.preventDefault();
    const by = ((xMax - xMin) / 40) * (e.shiftKey ? 5 : 1);
    set(bind, Math.min(xMax, Math.max(xMin, x + dir * by)));
  };

  const flatPoint = (obj: any, sc: Scope, live: boolean) => {
    const x = evalNumber(obj.x, sc);
    if (!Number.isFinite(x)) return null;
    const X = cx.toX(x);
    const r = radiusOf(obj, 7);
    const bind = live && obj.draggable?.bind;
    return (
      <>
        {bind ? (
          <Handle
            x={X}
            y={Y_MID}
            onGrab={startDrag(bind)}
            keys={handleKeys(obj, sc, [x], x, keyDrag(bind, x))}
          />
        ) : (
          <Dot x={X} y={Y_MID} obj={obj} r={r} />
        )}
        {obj.label && (!obj.draggable || obj.id !== readout) && (
          <Name
            x={X + (obj.labelOffset?.[0] ?? 0)}
            y={Y_MID - r - 10 + (obj.labelOffset?.[1] ?? 0)}
            text={obj.label}
            scope={sc}
            color={INK}
            weight={600}
            anchor="middle"
          />
        )}
      </>
    );
  };

  const pointNode = (obj: any, sc: Scope, live: boolean) => {
    if (look) return flatPoint(obj, sc, live);
    const x = evalNumber(obj.x, sc);
    if (!Number.isFinite(x)) return null;
    const X = cx.toX(x);
    const draggable = live && !!obj.draggable;
    const onPointerDown = draggable ? startDrag(obj.draggable.bind) : undefined;
    const color = resolveColor(obj.color);

    return (
      <>
        {draggable && (
          <>
            <circle cx={X} cy={Y_MID} r={12} fill={color} opacity={0.18} />
            <circle cx={X} cy={Y_MID} r={20} fill="transparent" onPointerDown={onPointerDown} />
          </>
        )}
        <circle
          cx={X}
          cy={Y_MID}
          r={6}
          fill={obj.open ? GROUND : color}
          stroke={obj.open ? color : LABEL_HALO}
          strokeWidth={obj.open ? 2.5 : 2}
          onPointerDown={onPointerDown}
        />
        {obj.label && (
          <text
            x={X + (obj.labelOffset?.[0] ?? 0)}
            y={Y_MID - 16 + (obj.labelOffset?.[1] ?? 0)}
            textAnchor="middle"
            fontSize={12}
            fontWeight={700}
            fill={ink(obj, color)}
            stroke={LABEL_HALO}
            strokeWidth={3}
            paintOrder="stroke"
          >
            {sceneText(interpolate(obj.label, sc))}
          </text>
        )}
      </>
    );
  };

  const objects = expandObjects(ir.objects, scope);
  const readout = look ? readoutOf(ir.objects)?.id : undefined;
  const keys = objectKeys(objects);

  return (
    <div ref={wrapRef} className="w-full">
      <svg
        ref={svgRef}
        viewBox={`0 0 ${W} ${H}`}
        role={ir.space.alt ? 'group' : undefined}
        aria-label={ir.space.alt}
        className="w-full select-none"
        style={{ touchAction: look ? 'pan-y' : 'none' }}
      >
        {look ? (
          <FlatAxes {...flatLine([xMin, xMax], ir.space.xAxis, W, H, cx.toX)} />
        ) : (
          <>
            <line x1={0} y1={Y_MID} x2={W} y2={Y_MID} stroke={AXIS_LINE} strokeWidth={2} />
            {ir.space.xAxis && (
              <AxisTitle title={ir.space.xAxis} x={W - 8} y={Y_MID - 14} anchor="end" />
            )}
            {ticks}
          </>
        )}

        {objects.flatMap((obj, i) => {
          const ghost = obj.ghost;
          if (obj.type !== 'point' || !ghost) return [];
          if (
            (obj.phase === 'reveal' && !revealed) ||
            (obj.visibleIf && !evalBool(obj.visibleIf, scope))
          )
            return [];
          const { draggable: _drag, ...still } = obj;
          return ghost.values.map((v: number) => (
            <g key={`ghost-${keys[i]}-${v}`} data-ghost opacity={0.28} pointerEvents="none">
              {pointNode(still, { ...scope, [ghost.param]: v }, false)}
            </g>
          ));
        })}
        {objects.map((raw, i) => {
          const obj = look ? raw : contextual(raw);
          if (obj.phase === 'reveal' && !revealed) return null;
          if (obj.visibleIf && !evalBool(obj.visibleIf, scope)) return null;
          const alpha = alphaOf(obj, scope);
          if (alpha !== null && alpha < 0.01) return null;
          const opacity = alpha === null || alpha > 0.99 ? undefined : alpha;
          if (obj.type === 'point') {
            const inner = pointNode(obj, scope, true);
            if (!inner) return null;
            const drawn = drawOf(obj, scope);
            if (drawn <= 0) return null;
            const shown = (alpha === null ? 1 : alpha) * drawn;
            return (
              <g
                key={keys[i]}
                className={
                  obj.draggable ? 'scene-obj cursor-grab active:cursor-grabbing' : 'scene-obj'
                }
                data-obj={obj.id}
                data-attention={attentionOf(obj, attention, hoveredRole)}
                opacity={shown > 0.99 ? undefined : shown}
              >
                {inner}
              </g>
            );
          }
          if (obj.type === 'line') {
            const x1 = evalNumber(obj.x1 ?? 0, scope);
            const x2 = evalNumber(obj.x2 ?? 0, scope);
            if (!Number.isFinite(x1) || !Number.isFinite(x2)) return null;
            const color = resolveColor(obj.color);
            const sw = look ? LINE : (obj.strokeWidth ?? BAND);
            const ends = [x1, x2].map((x) => Math.min(W, Math.max(0, cx.toX(x))));
            const leaving = [x1, x2].map((x) => x < xMin || x > xMax);
            const dir = ends[1] >= ends[0] ? 1 : -1;
            const [a, b] = ends.map((e, k) =>
              leaving[k] ? e - (k === 1 ? dir : -dir) * HEAD * 0.7 : e
            );
            const heads = ends.flatMap((e, k) => {
              if (!leaving[k]) return [];
              const out = k === 1 ? dir : -dir;
              return [
                `${round(e)},${Y_MID} ${round(e - out * HEAD)},${Y_MID - HEAD * 0.55} ${round(e - out * HEAD)},${Y_MID + HEAD * 0.55}`,
              ];
            });
            return (
              <g
                key={keys[i]}
                className="scene-obj"
                data-obj={obj.id}
                data-attention={attentionOf(obj, attention, hoveredRole)}
                opacity={opacity}
              >
                <line
                  x1={round(a)}
                  y1={Y_MID}
                  x2={round(b)}
                  y2={Y_MID}
                  stroke={color}
                  strokeWidth={sw}
                  strokeLinecap={look ? 'round' : undefined}
                  strokeDasharray={look ? dots(obj.style) : dash(obj.style)}
                />
                {heads.map((points) => (
                  <polygon key={points} points={points} fill={color} />
                ))}
              </g>
            );
          }
          if (obj.type === 'vector') {
            const X1 = cx.toX(evalNumber(obj.x1, scope));
            const X2 = cx.toX(evalNumber(obj.x2, scope));
            if (![X1, X2].every(Number.isFinite) || Math.abs(X2 - X1) < 1) return null;
            const color = resolveColor(obj.color);
            const sw = look ? LINE : (obj.strokeWidth ?? STROKE.data);
            const y0 = Y_MID - JUMP_LIFT;
            const rise = Math.min(JUMP_MAX, Math.max(JUMP_MIN, Math.abs(X2 - X1) * 0.25));
            const bendX = (X1 + X2) / 2;
            const bendY = y0 - 2 * rise;
            const angle = Math.atan2(y0 - bendY, X2 - bendX);
            const head = Math.max(10, sw * 3.6);
            const spread = Math.PI / 8;
            const at = (back: number, turn: number): [number, number] => [
              round(X2 - back * Math.cos(angle + turn)),
              round(y0 - back * Math.sin(angle + turn)),
            ];
            const [nx, ny] = at(0.72 * head, 0);
            return (
              <g
                key={keys[i]}
                className="scene-obj"
                data-obj={obj.id}
                data-attention={attentionOf(obj, attention, hoveredRole)}
                opacity={opacity}
                stroke={color}
                fill={color}
              >
                <path
                  d={`M ${round(X1)} ${y0} Q ${round(bendX)} ${round(bendY)} ${nx} ${ny}`}
                  fill="none"
                  strokeWidth={sw}
                  strokeLinecap="round"
                  strokeDasharray={look ? dots(obj.style) : dash(obj.style)}
                />
                <polygon
                  points={`${round(X2)},${y0} ${at(head, -spread).join(',')} ${nx},${ny} ${at(head, spread).join(',')}`}
                  stroke="none"
                  strokeLinejoin="round"
                />
              </g>
            );
          }
          if (obj.type === 'brace') {
            return (
              <g
                key={keys[i]}
                className="scene-obj"
                data-obj={obj.id}
                data-attention={attentionOf(obj, attention, hoveredRole)}
                opacity={opacity}
              >
                <Brace
                  obj={look ? { ...obj, strokeWidth: LINE } : obj}
                  scope={scope}
                  cx={{ ...cx, toY: () => Y_MID - BRACE_LIFT }}
                  points={{}}
                  startDrag={() => () => undefined}
                />
              </g>
            );
          }
          if (obj.type === 'label') {
            const x = evalNumber(obj.x, scope);
            if (!Number.isFinite(x)) return null;
            const X = cx.toX(x);
            return (
              <g
                key={keys[i]}
                className="scene-obj"
                data-obj={obj.id}
                data-attention={attentionOf(obj, attention, hoveredRole)}
                opacity={opacity}
              >
                {look ? (
                  <Name
                    x={X}
                    y={Y_MID - 28}
                    text={obj.text}
                    tex={obj.tex}
                    scope={scope}
                    anchor="middle"
                    size={obj.fontSize || obj.tex ? labelSize(obj, cx) : 12}
                    color={obj.color ? resolveColor(obj.color) : INK}
                  />
                ) : (
                  <text
                    x={X}
                    y={Y_MID - 28}
                    textAnchor="middle"
                    fontSize={obj.fontSize ?? 12}
                    fill={ink(obj, resolveColor(obj.color))}
                    stroke={LABEL_HALO}
                    strokeWidth={2}
                    paintOrder="stroke"
                  >
                    {sceneText(interpolate(obj.text, scope))}
                  </text>
                )}
              </g>
            );
          }
          return null;
        })}
        {attention.surround?.map((id) => (
          <Surround key={`surround-${id}`} id={id} svgRef={svgRef} />
        ))}
      </svg>
    </div>
  );
}
