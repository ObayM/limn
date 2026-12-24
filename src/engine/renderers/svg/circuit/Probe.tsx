'use client';
import { useState, type KeyboardEvent } from 'react';
import { useScene } from '@/engine/runtime/SceneProvider';
import { evalBool } from '@/engine/runtime/eval';
import { endsOf, isPart, nodeKey } from '@/engine/circuit/parts';
import { useSceneText } from '@/engine/artex/context';
import { useLook } from '@/engine/look';
import { useT } from '@/components/i18n/LocaleProvider';
import { LABEL_HALO, READOUT_FONT } from '@/engine/colors';
import type { CoordSystem } from '@/engine/renderers/svg/types';
import type { SceneIR } from '@/engine/ir/types';
import type { Overlay } from '../overlays';
import { useCircuit } from './useCircuit';

const INK = 'var(--color-neutral-700)';

function useProbePoints(cx: CoordSystem, ir: SceneIR) {
  const { scope } = useScene();
  const points = new Map<string, [number, number]>();
  for (const o of ir.objects) {
    if (!isPart(o) || o.kind === 'node') continue;
    if (o.visibleIf && !evalBool(o.visibleIf, scope)) continue;
    for (const pt of endsOf(o)) points.set(nodeKey(pt), [cx.toX(pt[0]), cx.toY(pt[1])]);
  }
  return points;
}

type Picks = { picks: string[]; setPicks: (p: string[]) => void };

function ProbeTargets({ ir, cx, picks, setPicks }: { ir: SceneIR; cx: CoordSystem } & Picks) {
  const t = useT();
  const look = useLook();
  const points = useProbePoints(cx, ir);
  const live = picks.filter((k) => points.has(k));
  const pick = (key: string) =>
    setPicks(live.length >= 2 ? [key] : live.includes(key) ? live : [...live, key]);
  const onKey = (key: string) => (e: KeyboardEvent) => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    e.preventDefault();
    pick(key);
  };
  return (
    <g data-probe="">
      {[...points].map(([key, [x, y]], i) => (
        <g
          key={key}
          role="button"
          tabIndex={0}
          aria-label={t('scene.probePoint', { n: i + 1 })}
          aria-pressed={live.includes(key)}
          className="outline-none focus-visible:outline-2 focus-visible:outline-primary-500"
          style={{ cursor: 'pointer' }}
          onClick={() => pick(key)}
          onKeyDown={onKey(key)}
        >
          <circle cx={x} cy={y} r={look ? 22 : 14} fill="transparent" />
        </g>
      ))}
    </g>
  );
}

function ProbeMarks({ ir, cx, picks }: { ir: SceneIR; cx: CoordSystem; picks: string[] }) {
  const circuit = useCircuit(ir.objects);
  const sceneText = useSceneText();
  const t = useT();
  const points = useProbePoints(cx, ir);
  if (!circuit) return null;
  const live = picks.filter((k) => points.has(k));

  const raw =
    live.length === 2 && !circuit.short
      ? (circuit.V[live[0]] ?? NaN) - (circuit.V[live[1]] ?? NaN)
      : NaN;
  const drop = Math.abs(raw) < 0.005 ? 0 : raw;
  const readout =
    live.length === 0
      ? t('scene.probeStart')
      : live.length === 1
        ? t('scene.probeMore')
        : t('scene.probeReading', {
            value: Number.isFinite(drop)
              ? `${drop < 0 ? '−' : ''}${sceneText(Math.abs(drop).toFixed(2))} V`
              : '?',
          });

  return (
    <g pointerEvents="none">
      {[...points].map(([key, [x, y]]) => {
        const at = live.indexOf(key);
        return (
          <circle
            key={key}
            cx={x}
            cy={y}
            r={at >= 0 ? 6 : 3.5}
            stroke={LABEL_HALO}
            strokeWidth={at >= 0 ? 2 : 1}
            style={{
              fill: at === 0 ? 'var(--scene-danger)' : INK,
              opacity: at >= 0 ? 1 : 0.4,
            }}
          />
        );
      })}
      <text
        x={10}
        y={18}
        fontSize={14}
        fontWeight={600}
        fill={INK}
        stroke={LABEL_HALO}
        strokeWidth={3}
        paintOrder="stroke"
        style={{ fontFamily: READOUT_FONT, fontVariantNumeric: 'tabular-nums' }}
        aria-live="polite"
      >
        {readout}
      </text>
    </g>
  );
}

export function useProbe(ir: SceneIR): (cx: CoordSystem) => Overlay {
  const [picks, setPicks] = useState<string[]>([]);
  if (ir.space.type !== 'circuit' || ir.space.probe !== true) return () => ({});
  return (cx) => ({
    under: <ProbeTargets ir={ir} cx={cx} picks={picks} setPicks={setPicks} />,
    over: <ProbeMarks ir={ir} cx={cx} picks={picks} />,
  });
}
