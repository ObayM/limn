'use client';
import React, { useEffect, useRef, useState } from 'react';
import { useScene } from '@/engine/runtime/SceneProvider';
import { evalNumber, evalBool, interpolate, alphaOf, drawOf } from '@/engine/runtime/eval';
import { expandObjects } from '@/engine/runtime/expand';
import { resolveColor, AXIS_LINE, AXIS_LABEL, LABEL_HALO, GROUND } from '@/engine/colors';
import type { SceneIR, Scope } from '@/engine/ir/types';
import type { CoordSystem } from './types';
import { objectKeys } from './keys';
import AxisTitle from './AxisTitle';
import { useHoveredRole, attentionOf, Surround } from './attention';
import { contextual, ink } from './context';
import type { InputLayerConfig } from './InputLayer';
import { useSceneText } from '@/engine/artex/context';

const DEFAULT_W = 640;
const H = 120;
const PAD = 24;
const Y_MID = H / 2;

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

  const pointNode = (obj: any, sc: Scope, live: boolean) => {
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
            x={X}
            y={Y_MID - 16}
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
  const keys = objectKeys(objects);

  return (
    <div ref={wrapRef} className="w-full">
      <svg
        ref={svgRef}
        viewBox={`0 0 ${W} ${H}`}
        role={ir.space.alt ? 'group' : undefined}
        aria-label={ir.space.alt}
        className="w-full select-none"
        style={{ touchAction: 'none' }}
      >
        <line x1={0} y1={Y_MID} x2={W} y2={Y_MID} stroke={AXIS_LINE} strokeWidth={2} />
        {ir.space.xAxis && (
          <AxisTitle title={ir.space.xAxis} x={W - 8} y={Y_MID - 14} anchor="end" />
        )}
        {ticks}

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
          const obj = contextual(raw);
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
              </g>
            );
          }
          return null;
        })}
        {attention.surround?.map((id) => (
          <Surround key={`surround-${id}`} id={id} svgRef={svgRef} scope={scope} />
        ))}
      </svg>
    </div>
  );
}
