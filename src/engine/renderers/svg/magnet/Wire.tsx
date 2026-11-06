import type { ReactNode } from 'react';
import { evalNumber, interpolate } from '@/engine/runtime/eval';
import { resolveColor, GROUND, LABEL_HALO } from '@/engine/colors';
import { useSceneText } from '@/engine/artex/context';
import { shortNum } from '@/engine/format';
import { wireField } from '@/engine/magnet/solve';
import type { WireIR } from '@/engine/magnet/parts';
import type { PrimProps } from '@/engine/renderers/svg/types';
import { px } from '@/engine/renderers/svg/coords';
import { KeepOut, Mark, arrowHead } from './Marks';
import { useT } from '@/components/i18n/LocaleProvider';
import { useMagnet } from './useMagnet';

const RADIUS = 10;
const BODY = 5;
const FIRST = 24;
const GROW = 1.55;
const ALONG = 30;

function PageWire({ w, cx, scope }: { w: WireIR; cx: PrimProps['cx']; scope: PrimProps['scope'] }) {
  const magnet = useMagnet();
  const t = useT();
  const sceneText = useSceneText();
  const color = resolveColor(w.color ?? 'current');
  const field = resolveColor('field');
  const [x1, y1] = [cx.toX(evalNumber(w.x1, scope)), cx.toY(evalNumber(w.y1, scope))];
  const [x2, y2] = [cx.toX(evalNumber(w.x2!, scope)), cx.toY(evalNumber(w.y2!, scope))];
  const len = Math.hypot(x2 - x1, y2 - y1);
  if (![x1, y1, x2, y2].every(Number.isFinite) || !(len > 0)) return null;
  const live = magnet?.sources.wires.find((q) => q.id === w.id);
  const current = live?.I ?? 0;
  const [ux, uy] = [(x2 - x1) / len, (y2 - y1) / len];
  const [lx, ly] = [uy, -ux];
  const angle = Math.atan2(uy, ux) + (current < 0 ? Math.PI : 0);
  const [mx, my] = [(x1 + x2) / 2, (y1 + y2) / 2];
  const sources = magnet?.sources;

  const marks: ReactNode[] = [];
  if (sources && live && live.kind === 'page' && current !== 0) {
    const nAlong = Math.max(1, Math.floor(len / ALONG));
    for (let k = 0, off = FIRST; k < 7; k++, off *= GROW) {
      const r = 6.5 * Math.pow(FIRST / off, 0.8);
      const opacity = Math.max(0.3, 1 - k * 0.12);
      for (const side of [1, -1]) {
        for (let i = 0; i < nAlong; i++) {
          const along = ((i + 0.5) * len) / nAlong;
          const x = x1 + ux * along + lx * off * side;
          const y = y1 + uy * along + ly * off * side;
          if (x < 6 || x > cx.W - 6 || y < 6 || y > cx.H - 6) continue;
          const bz = wireField(sources, live, cx.fromX(x), cx.fromY(y))[2];
          marks.push(
            <Mark key={`${k}:${side}:${i}`} x={x} y={y} r={r} out={bz > 0} opacity={opacity} />
          );
        }
      }
    }
  }

  const label = w.label ? sceneText(interpolate(w.label, scope)) : null;
  return (
    <g
      role="img"
      aria-label={t(current < 0 ? 'scene.wirePageBack' : 'scene.wirePage', {
        id: w.id,
        value: shortNum(Math.abs(current)),
      })}
    >
      <g fill={field} stroke={field} pointerEvents="none">
        {marks}
      </g>
      <line
        x1={px(x1)}
        y1={px(y1)}
        x2={px(x2)}
        y2={px(y2)}
        stroke={color}
        strokeWidth={w.strokeWidth ?? BODY}
        strokeLinecap="round"
      />
      <polygon
        points={arrowHead(mx + Math.cos(angle) * 9, my + Math.sin(angle) * 9, angle, 16)}
        fill={GROUND}
        stroke={color}
        strokeWidth={2}
        strokeLinejoin="round"
      />
      {label && (
        <text
          data-label
          x={px(x2 + ux * 8 + lx * 12)}
          y={px(y2 + uy * 8 + ly * 12)}
          fontSize={13}
          fontWeight={600}
          stroke={LABEL_HALO}
          strokeWidth={3}
          paintOrder="stroke"
          fill="var(--color-neutral-700)"
        >
          {label}
        </text>
      )}
    </g>
  );
}

function PerpWire({ w, cx, scope }: { w: WireIR; cx: PrimProps['cx']; scope: PrimProps['scope'] }) {
  const magnet = useMagnet();
  const t = useT();
  const sceneText = useSceneText();
  const color = resolveColor(w.color ?? 'current');
  const [x, y] = [cx.toX(evalNumber(w.x1, scope)), cx.toY(evalNumber(w.y1, scope))];
  if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
  const live = magnet?.sources.wires.find((q) => q.id === w.id);
  const out = (live?.I ?? 0) >= 0;
  const label = w.label ? sceneText(interpolate(w.label, scope)) : null;
  const d = RADIUS * 0.45;
  return (
    <g
      role="img"
      aria-label={t(out ? 'scene.wireOut' : 'scene.wireIn', {
        id: w.id,
        value: shortNum(Math.abs(live?.I ?? 0)),
      })}
    >
      <KeepOut x={x} y={y} r={RADIUS} />
      <circle
        cx={px(x)}
        cy={px(y)}
        r={RADIUS}
        fill={GROUND}
        stroke={color}
        strokeWidth={w.strokeWidth ?? 2.5}
      />
      {out ? (
        <circle cx={px(x)} cy={px(y)} r={3.2} fill={color} />
      ) : (
        <path
          d={`M ${px(x - d)} ${px(y - d)} L ${px(x + d)} ${px(y + d)} M ${px(x - d)} ${px(y + d)} L ${px(x + d)} ${px(y - d)}`}
          stroke={color}
          strokeWidth={2.2}
          strokeLinecap="round"
          fill="none"
        />
      )}
      {label && (
        <text
          data-label
          x={px(x + RADIUS + 6)}
          y={px(y - RADIUS)}
          fontSize={13}
          fontWeight={600}
          stroke={LABEL_HALO}
          strokeWidth={3}
          paintOrder="stroke"
          fill="var(--color-neutral-700)"
        >
          {label}
        </text>
      )}
    </g>
  );
}

export default function Wire({ obj, scope, cx }: PrimProps) {
  const w = obj as WireIR;
  return w.x2 !== undefined ? (
    <PageWire w={w} cx={cx} scope={scope} />
  ) : (
    <PerpWire w={w} cx={cx} scope={scope} />
  );
}
