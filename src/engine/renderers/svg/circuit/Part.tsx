import { useEffect, useState, type KeyboardEvent } from 'react';
import { evalBool, interpolate } from '@/engine/runtime/eval';
import { useScene } from '@/engine/runtime/SceneProvider';
import type { CircuitView } from '@/engine/circuit/domain';
import { useSceneText } from '@/engine/artex/context';
import { isClosed, isOpen, isThrown, partPower } from '@/engine/circuit/scene';
import { circuitOf, endsOf, isAutoId, isPart, nodeKey, type PartIR } from '@/engine/circuit/parts';
import { LABEL_HALO, READOUT_FONT, resolveColor } from '@/engine/colors';
import { meterReading } from '@/engine/format';
import { DEAD, potentialColor as potentialColorOf } from '@/engine/circuit/colors';
import type { PrimProps } from '@/engine/renderers/svg/types';
import { px } from '@/engine/renderers/svg/coords';
import type { SceneIR } from '@/engine/ir/types';
import { CARRIERS, type Carriers } from '@/engine/ir/schema';
import { TexLabel } from '@/engine/renderers/svg/primitives/Label';
import Beads, { evenGap } from './Beads';
import { useT } from '@/components/i18n/LocaleProvider';
import { useCircuit } from './useCircuit';

const INK = 'var(--color-neutral-700)';
const WIRE = 3.5;
const BODY = 2;

type V2 = [number, number];
const add = (a: V2, b: V2, k = 1): V2 => [a[0] + b[0] * k, a[1] + b[1] * k];

function potentialColor(v: number | undefined, circuit: CircuitView): string {
  return potentialColorOf(v, circuit.vmax, circuit.short);
}

const texOf = (text: string) =>
  text.length > 2 && text.startsWith('$') && text.endsWith('$') ? text.slice(1, -1) : null;

const texWidth = (tex: string) =>
  tex.replace(/\\[A-Za-z]+/g, 'x').replace(/[{}^_]/g, '').length * 9;

// with both streams on, the conventional beads run along the outside of the
// loop and the electrons along the inside, so neither row hides the other
const BOTH_SHIFT = 4;

function carriersOf(carriers: SceneIR['space']['carriers'], scope: PrimProps['scope']): Carriers {
  if (!carriers) return 'conventional';
  if (typeof carriers === 'string') return carriers;
  const picked = scope[carriers.bind];
  return CARRIERS.find((c) => c === picked) ?? 'conventional';
}

function meterValue(part: PartIR, circuit: CircuitView | null): number {
  if (!circuit || circuit.short) return NaN;
  if (part.kind === 'ammeter') return Math.abs(circuit.I[part.id] ?? 0);
  if (part.kind !== 'voltmeter') return NaN;
  const drop = (circuit.V[nodeKey(part.from)] ?? NaN) - (circuit.V[nodeKey(part.to)] ?? NaN);
  return Number.isFinite(drop) ? Math.abs(drop) : 0;
}

function useTrend(value: number): number {
  const [base, setBase] = useState(value);
  useEffect(() => {
    const settle = setTimeout(() => setBase(value), 2500);
    return () => clearTimeout(settle);
  }, [value]);
  const diff = value - base;
  return Number.isFinite(diff) && Math.abs(diff) > Math.max(1e-9, Math.abs(base) * 0.005)
    ? Math.sign(diff)
    : 0;
}

export default function Part({ obj, scope, cx }: PrimProps) {
  const { set, ir } = useScene();
  const part = obj as PartIR;
  const circuit = useCircuit(part);
  const sceneText = useSceneText();
  const t = useT();
  const value = meterValue(part, circuit);
  const trend = useTrend(value);
  if (!circuit) return null;

  const thrown = part.kind === 'switch2' && isThrown(part, scope);
  const rested = part.kind === 'switch2' && isOpen(part, scope);
  const toEnd = (thrown && part.to2) || part.to;
  const p1: V2 = [cx.toX(part.from[0]), cx.toY(part.from[1])];
  const p2: V2 = [cx.toX(toEnd[0]), cx.toY(toEnd[1])];
  if (![...p1, ...p2].every(Number.isFinite)) return null;
  const va = circuit.V[nodeKey(part.from)];
  const vb = circuit.V[nodeKey(toEnd)];
  const ca = potentialColor(va, circuit);
  const cb = potentialColor(vb, circuit);

  const dots = endsOf(part)
    .filter((pt) => (circuit.degree[nodeKey(pt)] ?? 0) >= 3)
    .map((pt) => (
      <circle
        key={nodeKey(pt)}
        cx={cx.toX(pt[0])}
        cy={cx.toY(pt[1])}
        r={4.5}
        style={{ fill: potentialColor(circuit.V[nodeKey(pt)], circuit) }}
      />
    ));

  if (part.kind === 'node') {
    const text = part.label ? interpolate(part.label, scope) : part.id;
    const tex = texOf(text);
    return (
      <g pointerEvents="none">
        <circle cx={p1[0]} cy={p1[1]} r={4.5} fill={INK} />
        {tex ? (
          <TexLabel
            x={p1[0] - 8}
            y={p1[1] - 9 + 15 * 0.325}
            text={tex}
            scope={scope}
            color={INK}
            span={200}
            anchor="end"
            fontSize={15}
          />
        ) : (
          <text
            x={p1[0] - 8}
            y={p1[1] - 9}
            textAnchor="end"
            fontSize={15}
            fontWeight={700}
            fill={INK}
            stroke={LABEL_HALO}
            strokeWidth={3}
            paintOrder="stroke"
          >
            {sceneText(text)}
          </text>
        )}
      </g>
    );
  }

  const len = Math.hypot(p2[0] - p1[0], p2[1] - p1[1]);
  const u: V2 = [(p2[0] - p1[0]) / len, (p2[1] - p1[1]) / len];
  const mid: V2 = [(p1[0] + p2[0]) / 2, (p1[1] + p2[1]) / 2];
  const centre: V2 = [cx.W / 2, cx.H / 2];
  const flip = (mid[0] - centre[0]) * -u[1] + (mid[1] - centre[1]) * u[0] < 0 ? -1 : 1;
  const n: V2 = [-u[1] * flip, u[0] * flip];
  const angle = px((Math.atan2(u[1], u[0]) * 180) / Math.PI);

  const lead = (from: V2, to: V2, color: string, key: string) => (
    <line
      key={key}
      x1={from[0]}
      y1={from[1]}
      x2={to[0]}
      y2={to[1]}
      strokeWidth={WIRE}
      strokeLinecap="round"
      style={{ stroke: color }}
    />
  );
  const withLeads = (half: number) => [
    lead(p1, add(mid, u, -half), ca, 'la'),
    lead(add(mid, u, half), p2, cb, 'lb'),
  ];
  const link = circuit.chain[part.id];
  const scale = Math.abs(cx.toX(1) - cx.toX(0));
  const carriers = carriersOf(ir.space.carriers, scope);
  const side0 = -u[1] * n[0] + u[0] * n[1] > 0 ? 1 : -1;
  const stream = (electrons: boolean, hidden: boolean) => (
    <Beads
      key={electrons ? 'e' : 'i'}
      from={p1}
      to={p2}
      current={circuit.I[part.id] ?? 0}
      iref={circuit.iref}
      offset={(link?.sense ?? 1) * (link?.at ?? 0) * scale}
      gap={evenGap(link?.loop === undefined ? undefined : link.loop * scale)}
      hidden={hidden}
      electrons={electrons}
      shift={carriers === 'both' ? side0 * (electrons ? -BOTH_SHIFT : BOTH_SHIFT) : 0}
    />
  );
  const beads = (hidden = false) => [
    carriers !== 'electrons' && stream(false, hidden),
    carriers !== 'conventional' && stream(true, hidden),
  ];

  const others = ir.objects
    .filter(
      (o): o is PartIR =>
        isPart(o) && o !== obj && o.kind !== 'node' && circuitOf(o) === circuitOf(part)
    )
    .filter((o) => !o.visibleIf || evalBool(o.visibleIf, scope))
    .map((o) => [
      [cx.toX(o.from[0]), cx.toY(o.from[1])],
      [cx.toX(o.to[0]), cx.toY(o.to[1])],
    ]);
  const side = (gap: number, text: string, mono = false, measure = text, suffix = '') => {
    const tex = mono ? null : texOf(text);
    const width = tex ? texWidth(tex) : measure.length * (mono ? 8.5 : 9);
    const box = (d: V2) => {
      const at = add(mid, d, gap);
      const horizontal = Math.abs(d[0]) > 0.5;
      const x0 = horizontal ? (d[0] > 0 ? at[0] : at[0] - width) : at[0] - width / 2;
      return { at, x0, x1: x0 + width, y0: at[1] - 9, y1: at[1] + 9 };
    };
    const inside = (d: V2) => {
      const b = box(d);
      return b.x0 > 2 && b.x1 < cx.W - 2 && b.y0 > 2 && b.y1 < cx.H - 2;
    };
    const clear = (d: V2) => {
      const b = box(d);
      return !others.some(([q1, q2]) =>
        Array.from({ length: 17 }, (_, i) => i / 16).some((t) => {
          const x = q1[0] + (q2[0] - q1[0]) * t;
          const y = q1[1] + (q2[1] - q1[1]) * t;
          return x > b.x0 - 4 && x < b.x1 + 4 && y > b.y0 - 4 && y < b.y1 + 4;
        })
      );
    };
    const back: V2 = [-n[0], -n[1]];
    const dir = [n, back].find((d) => inside(d) && clear(d)) ?? [n, back].find(inside) ?? n;
    const at = add(mid, dir, gap);
    const anchor = Math.abs(dir[0]) > 0.5 ? (dir[0] > 0 ? 'start' : 'end') : 'middle';
    if (tex)
      return (
        <TexLabel
          x={at[0]}
          y={at[1] + 15 * 0.325}
          text={tex}
          scope={scope}
          color={INK}
          span={200}
          anchor={anchor}
          fontSize={15}
        />
      );
    return (
      <text
        data-label
        x={at[0]}
        y={at[1]}
        textAnchor={anchor}
        dominantBaseline="central"
        fontSize={mono ? 14 : 15}
        fontWeight={mono ? 600 : 700}
        fill={INK}
        stroke={LABEL_HALO}
        strokeWidth={3}
        paintOrder="stroke"
        style={mono ? { fontFamily: READOUT_FONT, fontVariantNumeric: 'tabular-nums' } : undefined}
      >
        {sceneText(text)}
        {suffix}
      </text>
    );
  };
  const label = part.label ? interpolate(part.label, scope) : null;

  if (part.kind === 'switch2' && part.to2) {
    const throwA: V2 = [cx.toX(part.to[0]), cx.toY(part.to[1])];
    const throwB: V2 = [cx.toX(part.to2[0]), cx.toY(part.to2[1])];
    if (![...throwA, ...throwB].every(Number.isFinite)) return null;
    const bearing = (pt: V2) => (Math.atan2(pt[1] - p1[1], pt[0] - p1[0]) * 180) / Math.PI;
    const first = bearing(throwA);
    const turn = ((bearing(throwB) - first + 540) % 360) - 180;
    const reach = rested
      ? 0.85 *
        Math.min(
          Math.hypot(throwA[0] - p1[0], throwA[1] - p1[1]),
          Math.hypot(throwB[0] - p1[0], throwB[1] - p1[1])
        )
      : Math.hypot(p2[0] - p1[0], p2[1] - p1[1]);
    const leverAngle = rested ? first + turn / 2 : first + (thrown ? turn : 0);
    const toggle = part.bind ? () => set(part.bind!, !thrown) : undefined;
    const onKey = (e: KeyboardEvent) => {
      if (!toggle || (e.key !== 'Enter' && e.key !== ' ')) return;
      e.preventDefault();
      toggle();
    };
    const contact = (at: V2, key: string) => (
      <circle
        key={key}
        cx={at[0]}
        cy={at[1]}
        r={3.5}
        fill={LABEL_HALO}
        stroke={INK}
        strokeWidth={BODY}
      />
    );
    return (
      <g
        data-throw={rested ? 'open' : thrown ? 1 : 0}
        role={toggle ? 'switch' : undefined}
        aria-checked={toggle ? thrown : undefined}
        aria-label={
          toggle ? t('scene.switch', { name: isAutoId(part.id) ? '' : part.id }).trim() : undefined
        }
        tabIndex={toggle ? 0 : undefined}
        className={
          toggle
            ? 'outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-500'
            : undefined
        }
        onClick={toggle}
        onKeyDown={onKey}
        style={toggle ? { cursor: 'pointer' } : undefined}
      >
        {beads(rested)}
        <g
          className="transition-transform duration-150 ease-out"
          style={{
            transformOrigin: '0 0',
            transformBox: 'view-box',
            transform: `translate(${px(p1[0])}px, ${px(p1[1])}px) rotate(${px(leverAngle)}deg) scaleX(${px(reach)})`,
          }}
        >
          {toggle && (
            <line
              x1={0}
              y1={0}
              x2={1}
              y2={0}
              stroke="transparent"
              strokeWidth={28}
              strokeLinecap="round"
              vectorEffect="non-scaling-stroke"
              pointerEvents="stroke"
            />
          )}
          <line
            x1={0}
            y1={0}
            x2={1}
            y2={0}
            stroke={INK}
            strokeWidth={WIRE}
            strokeLinecap="round"
            vectorEffect="non-scaling-stroke"
          />
        </g>
        {contact(p1, 'pivot')}
        {contact(throwA, 'a')}
        {contact(throwB, 'b')}
        {dots}
        {label && side(20, label)}
      </g>
    );
  }

  if (part.kind === 'wire') {
    return (
      <g pointerEvents="none">
        {lead(p1, p2, ca, 'w')}
        {beads()}
        {dots}
        {label && side(14, label)}
      </g>
    );
  }

  if (part.kind === 'resistor' || part.kind === 'rheostat') {
    const half = Math.max(6, Math.min(22, len / 2 - 6));
    return (
      <g pointerEvents="none">
        {withLeads(half)}
        {beads()}
        <rect
          x={mid[0] - half}
          y={mid[1] - 7}
          width={half * 2}
          height={14}
          rx={2}
          fill={LABEL_HALO}
          stroke={INK}
          strokeWidth={BODY}
          transform={`rotate(${angle} ${mid[0]} ${mid[1]})`}
        />
        {part.kind === 'rheostat' && (
          <path
            d={`M ${add(add(mid, u, -half - 4), n, -12).join(' ')} L ${add(add(mid, u, half + 2), n, 12).join(' ')}`}
            stroke={INK}
            strokeWidth={BODY}
            strokeLinecap="round"
            fill="none"
          />
        )}
        {dots}
        {label && side(22, label)}
      </g>
    );
  }

  if (part.kind === 'lamp') {
    const r = Math.max(6, Math.min(13, len / 2 - 6));
    const power = partPower(circuit, part) / (circuit.full[part.id] || 1);
    const glow = Number.isFinite(power) ? Math.max(0, Math.min(1, power)) : 0;
    const k = r * 0.7;
    const d1 = add(add(mid, u, -k), n, -k);
    const d2 = add(add(mid, u, k), n, k);
    const d3 = add(add(mid, u, -k), n, k);
    const d4 = add(add(mid, u, k), n, -k);
    return (
      <g pointerEvents="none">
        {withLeads(r)}
        {beads()}
        <circle
          cx={mid[0]}
          cy={mid[1]}
          r={r}
          stroke={INK}
          strokeWidth={BODY}
          style={{
            fill: `color-mix(in oklch, var(--scene-warning) ${Math.round(glow * 100)}%, ${LABEL_HALO})`,
          }}
        />
        <path
          d={`M ${d1.join(' ')} L ${d2.join(' ')} M ${d3.join(' ')} L ${d4.join(' ')}`}
          stroke={INK}
          strokeWidth={BODY}
        />
        {dots}
        {label && side(r + 10, label)}
      </g>
    );
  }

  if (part.kind === 'battery') {
    const plus = add(mid, u, 4);
    const minus = add(mid, u, -4);
    const showInner = part.inner !== undefined && evalBool(part.inner, scope);
    const boxHalf = len / 2 + 6;
    const resistor = Math.min(32, len / 2 - 22);
    const rAt = add(mid, u, 16 + resistor / 2);
    const rink = resolveColor('resistance');
    return (
      <g pointerEvents="none">
        {lead(p1, minus, ca, 'la')}
        {lead(plus, p2, cb, 'lb')}
        {beads()}
        <line
          x1={add(plus, n, 14)[0]}
          y1={add(plus, n, 14)[1]}
          x2={add(plus, n, -14)[0]}
          y2={add(plus, n, -14)[1]}
          stroke={INK}
          strokeWidth={2.5}
        />
        <line
          x1={add(minus, n, 7)[0]}
          y1={add(minus, n, 7)[1]}
          x2={add(minus, n, -7)[0]}
          y2={add(minus, n, -7)[1]}
          stroke={INK}
          strokeWidth={5}
        />
        {part.signs &&
          (
            [
              ['+', add(add(plus, u, 11), n, -12)],
              ['−', add(add(minus, u, -11), n, -12)],
            ] as [string, V2][]
          ).map(([sign, at]) => (
            <text
              key={sign}
              x={at[0]}
              y={at[1]}
              textAnchor="middle"
              dominantBaseline="central"
              fontSize={17}
              fontWeight={700}
              fill={INK}
              stroke={LABEL_HALO}
              strokeWidth={3}
              paintOrder="stroke"
            >
              {sign}
            </text>
          ))}
        {showInner && (
          <>
            <rect
              x={mid[0] - boxHalf}
              y={mid[1] - 24}
              width={boxHalf * 2}
              height={48}
              rx={4}
              fill="none"
              stroke={INK}
              strokeWidth={1.5}
              strokeDasharray="6 4"
              transform={`rotate(${angle} ${mid[0]} ${mid[1]})`}
            />
            {resistor >= 8 && (
              <>
                <rect
                  x={rAt[0] - resistor / 2}
                  y={rAt[1] - 6}
                  width={resistor}
                  height={12}
                  rx={2}
                  fill={LABEL_HALO}
                  stroke={rink}
                  strokeWidth={BODY}
                  transform={`rotate(${angle} ${rAt[0]} ${rAt[1]})`}
                />
                <text
                  x={add(rAt, n, 15)[0]}
                  y={add(rAt, n, 15)[1]}
                  textAnchor="middle"
                  dominantBaseline="central"
                  fontSize={14}
                  fontStyle="italic"
                  fontWeight={700}
                  fill={rink}
                  stroke={LABEL_HALO}
                  strokeWidth={3}
                  paintOrder="stroke"
                >
                  r
                </text>
              </>
            )}
          </>
        )}
        {dots}
        {label && side(showInner ? 36 : 24, label)}
      </g>
    );
  }

  if (part.kind === 'switch') {
    const closed = isClosed(part, scope);
    const half = Math.max(6, Math.min(14, len / 2 - 6));
    const a = add(mid, u, -half);
    const b = add(mid, u, half);
    const open = add(add(a, u, half * 2 * Math.cos(0.5)), n, half * 2 * Math.sin(0.5));
    const tip: V2 = closed ? b : [px(open[0]), px(open[1])];
    const toggle = part.bind ? () => set(part.bind!, !closed) : undefined;
    const onKey = (e: KeyboardEvent) => {
      if (!toggle || (e.key !== 'Enter' && e.key !== ' ')) return;
      e.preventDefault();
      toggle();
    };
    return (
      <g
        role={toggle ? 'switch' : undefined}
        aria-checked={toggle ? closed : undefined}
        aria-label={
          toggle ? t('scene.switch', { name: isAutoId(part.id) ? '' : part.id }).trim() : undefined
        }
        tabIndex={toggle ? 0 : undefined}
        className={
          toggle
            ? 'outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-500'
            : undefined
        }
        onClick={toggle}
        onKeyDown={onKey}
        style={toggle ? { cursor: 'pointer' } : undefined}
      >
        {toggle && <circle cx={mid[0]} cy={mid[1]} r={Math.max(22, half + 8)} fill="transparent" />}
        {lead(p1, a, ca, 'la')}
        {lead(b, p2, cb, 'lb')}
        {beads(!closed)}
        <line
          x1={a[0]}
          y1={a[1]}
          x2={tip[0]}
          y2={tip[1]}
          stroke={INK}
          strokeWidth={WIRE}
          strokeLinecap="round"
        />
        <circle cx={a[0]} cy={a[1]} r={3.5} fill={LABEL_HALO} stroke={INK} strokeWidth={BODY} />
        <circle cx={b[0]} cy={b[1]} r={3.5} fill={LABEL_HALO} stroke={INK} strokeWidth={BODY} />
        {dots}
        {label && side(20, label)}
      </g>
    );
  }

  const r = Math.max(8, Math.min(15, len / 2 - 6));
  const ammeter = part.kind === 'ammeter';
  const arrow = part.blind ? '' : trend > 0 ? ' ↑' : trend < 0 ? ' ↓' : '';
  const shown = part.blind ? '?' : meterReading(value, ammeter ? 'A' : 'V');
  return (
    <g pointerEvents="none">
      {withLeads(r)}
      {beads()}
      <circle cx={mid[0]} cy={mid[1]} r={r} fill={LABEL_HALO} stroke={INK} strokeWidth={BODY} />
      <text
        x={mid[0]}
        y={mid[1]}
        textAnchor="middle"
        dominantBaseline="central"
        fontSize={15}
        fontWeight={700}
        fill={INK}
      >
        {ammeter ? 'A' : 'V'}
      </text>
      {dots}
      {side(r + 10, shown, true, `${shown} ↑`, arrow)}
      {label && side(r + 30, label)}
    </g>
  );
}
