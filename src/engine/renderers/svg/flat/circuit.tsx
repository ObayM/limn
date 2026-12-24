import { useEffect, useRef, type KeyboardEvent, type ReactNode } from 'react';
import { alphaOf, evalBool, interpolate } from '@/engine/runtime/eval';
import { useScene } from '@/engine/runtime/SceneProvider';
import { prefersReducedMotion } from '@/engine/runtime/frames';
import { useSceneText } from '@/engine/artex/context';
import type { CircuitView } from '@/engine/circuit/domain';
import { brightestLamp, partPower } from '@/engine/circuit/scene';
import { circuitOf, endsOf, isAutoId, isPart, nodeKey, type PartIR } from '@/engine/circuit/parts';
import type { Scope } from '@/engine/ir/types';
import type { CoordSystem, PrimProps } from '@/engine/renderers/svg/types';
import { useT } from '@/components/i18n/LocaleProvider';
import Beads, { evenGap } from '@/engine/renderers/svg/circuit/Beads';
import { carriersOf, meterValue, texOf, texWidth } from '@/engine/renderers/svg/circuit/reading';
import { useCircuit } from '@/engine/renderers/svg/circuit/useCircuit';
import { resolveColor } from '@/engine/colors';
import { meterReading } from '@/engine/format';
import { px } from '@/engine/renderers/svg/coords';
import { Bulb, Glow } from './Bulb';
import { along, leverOf, placePart, type Placed, type V2 } from './circuitPlace';
import Name from './Name';
import {
  CONTACT,
  DOTS,
  FACE_INK,
  HIT_RADIUS,
  INK,
  LINE,
  SECOND,
  SLATE,
  SLATE_RIM,
  TOUCH,
  rim,
} from './skin';

const WIRE = '#3d3d3d';
const LAMP = '#ffdc73';
const SLATE_INK = '#ececec';
const BEAD_GAP = 30;
const SWITCH_GAP = 30;
const LABEL_GAP = 12;
const LABEL_SIZE = 16;
const MINT = resolveColor('resistance');
const CORAL = resolveColor('charge');

const move = ([x, y]: V2, turn = 0, size = 1) =>
  `translate(${px(x)} ${px(y)}) rotate(${px(turn)}) scale(${px(size)})`;

const litOf = (circuit: CircuitView, part: PartIR, brightest: number) => {
  const power = partPower(circuit, part) / (part.full ?? brightest);
  return Number.isFinite(power) ? Math.min(1, Math.max(0, power)) : 0;
};

export function Wires({ part, scope, cx }: { part: PartIR; scope: Scope; cx: CoordSystem }) {
  const circuit = useCircuit(part);
  const at = placePart(part, scope, cx);
  if (!circuit || !at || part.kind === 'node') return null;
  const gap = SWITCH_GAP * at.size;
  const legs: [V2, V2][] =
    part.kind === 'switch2'
      ? []
      : part.kind === 'switch'
        ? [
            [at.a, along(at.mid, at.u, -gap)],
            [along(at.mid, at.u, gap), at.b],
          ]
        : [[at.a, at.b]];
  return (
    <g stroke={WIRE} strokeWidth={12} strokeLinecap="round" pointerEvents="none">
      {legs.map(([p, q], i) => (
        <line key={i} x1={p[0]} y1={p[1]} x2={q[0]} y2={q[1]} />
      ))}
      {endsOf(part)
        .filter((end) => (circuit.degree[nodeKey(end)] ?? 0) >= 3)
        .map((end) => (
          <circle
            key={nodeKey(end)}
            cx={cx.toX(end[0])}
            cy={cx.toY(end[1])}
            r={9}
            fill={WIRE}
            stroke="none"
          />
        ))}
    </g>
  );
}

export function Flow({ part, scope, cx }: { part: PartIR; scope: Scope; cx: CoordSystem }) {
  const { ir } = useScene();
  const circuit = useCircuit(part);
  const at = placePart(part, scope, cx);
  if (!circuit || !at || part.kind === 'node') return null;
  const link = circuit.chain[part.id];
  const scale = Math.abs(cx.toX(1) - cx.toX(0));
  const carriers = carriersOf(ir.space.carriers, scope);
  const both = carriers === 'both';
  const current = circuit.I[part.id] ?? 0;
  return (
    <g className="look-flow" opacity={Math.abs(current) > 1e-9 ? undefined : 0.3}>
      {[false, true]
        .filter((electrons) => both || electrons === (carriers === 'electrons'))
        .map((electrons) => (
          <Beads
            key={String(electrons)}
            from={at.a}
            to={at.b}
            current={current}
            iref={circuit.iref}
            offset={(link?.sense ?? 1) * (link?.at ?? 0) * scale}
            gap={evenGap(link?.loop === undefined ? undefined : link.loop * scale, BEAD_GAP)}
            hidden={!at.closed || at.rested}
            electrons={electrons}
            shift={both ? at.flip * (electrons ? -4 : 4) : 0}
            flat={{ r: both ? 3 : 4, fill: electrons ? resolveColor('primary') : LAMP }}
          />
        ))}
    </g>
  );
}

export function Light({ part, scope, cx }: { part: PartIR; scope: Scope; cx: CoordSystem }) {
  const { ir } = useScene();
  const circuit = useCircuit(part);
  const at = part.kind === 'lamp' ? placePart(part, scope, cx) : null;
  if (!circuit || !at) return null;
  const lit = litOf(circuit, part, brightestLamp(ir));
  const [x, y] = at.mid;
  const room = Math.min(x, y, cx.W - x, cx.H - y) / 0.9;
  return <Glow lit={lit} at={at.mid} reach={Math.min(at.size * 44 * (1.1 + 0.9 * lit), room)} />;
}

function Battery({ at }: { at: Placed }) {
  const shift = at.inner ? -40 : 0;
  const sign = { fill: 'none', strokeWidth: LINE, strokeLinecap: 'round' } as const;
  return (
    <g strokeWidth={LINE} strokeLinejoin="round">
      {at.inner && (
        <>
          <rect
            x={-104}
            y={-38}
            width={208}
            height={76}
            rx={14}
            fill="none"
            stroke={SLATE_RIM}
            strokeLinecap="round"
            strokeDasharray={DOTS}
          />
          <rect x={36} y={-12} width={48} height={24} rx={6} fill={MINT} stroke={rim(MINT)} />
          <text
            transform={move([60, 26 * at.flip], -at.angle)}
            y={5}
            textAnchor="middle"
            fontSize={15}
            fontStyle="italic"
            fontWeight={600}
            fill={MINT}
          >
            r
          </text>
        </>
      )}
      <g transform={`translate(${shift} 0)`}>
        <rect x={44} y={-11} width={16} height={22} rx={5} fill={SLATE_RIM} />
        <rect x={-48} y={-26} width={96} height={52} rx={12} fill={SLATE} stroke={SLATE_RIM} />
        <path
          d="M12 -26H36A12 12 0 0 1 48 -14V14A12 12 0 0 1 36 26H12Z"
          fill={CORAL}
          stroke={rim(CORAL)}
        />
        <path {...sign} transform={move([30, 0], -at.angle)} d="M-8 0H8M0 -8V8" stroke={FACE_INK} />
        <path {...sign} transform={move([-18, 0], -at.angle)} d="M-8 0H8" stroke={SLATE_INK} />
      </g>
    </g>
  );
}

function Resistor({ slides }: { slides: boolean }) {
  return (
    <g strokeWidth={LINE} strokeLinejoin="round" strokeLinecap="round">
      <rect x={-32} y={-14} width={64} height={28} rx={6} fill={MINT} stroke={rim(MINT)} />
      {slides && <path d="M-24 22L22 -20M8 -20H22V-6" fill="none" stroke={SECOND} />}
    </g>
  );
}

function Lever({ at, touch }: { at: Placed; touch: boolean }) {
  const ink = touch ? TOUCH : CONTACT;
  const sparks = useRef<SVGGElement>(null);
  const was = useRef(at.closed);
  useEffect(() => {
    const strikes = at.closed && !was.current && !prefersReducedMotion();
    was.current = at.closed;
    if (!strikes) return;
    for (const [i, spark] of [...(sparks.current?.children ?? [])].entries())
      spark.animate?.(
        [30, 47].map((reach, k) => ({
          opacity: 1 - k,
          transform: `translateX(30px) rotate(${(i - 1) * 50}deg) translateY(${at.flip * (reach - 17)}px)`,
        })),
        { delay: 80, duration: 340, easing: 'ease-out' }
      );
  }, [at.closed, at.flip]);
  return (
    <>
      <circle cx={30} r={10} fill={CONTACT} />
      <g
        className="look-lever"
        style={{ transform: `translateX(-30px) rotate(${at.closed ? 0 : 34 * at.flip}deg)` }}
      >
        <rect x={-7} y={-7} width={74} height={14} rx={7} fill={ink} />
      </g>
      <circle cx={-30} r={10} fill={ink} />
      <g ref={sparks} fill={LAMP}>
        {[0, 1, 2].map((i) => (
          <rect key={i} x={-2} y={-7} width={4} height={14} rx={2} opacity={0} />
        ))}
      </g>
    </>
  );
}

function TwoWay({ part, at, cx }: { part: PartIR; at: Placed; cx: CoordSystem }) {
  const lever = leverOf(part, at, cx);
  const ink = part.bind ? TOUCH : CONTACT;
  return (
    <>
      {lever.throws.map(([x, y], i) => (
        <circle key={i} cx={x} cy={y} r={9} fill={CONTACT} />
      ))}
      <g
        className="look-lever"
        style={{
          transform: `translate(${px(at.a[0])}px, ${px(at.a[1])}px) rotate(${px(lever.heading)}deg)`,
        }}
      >
        <rect x={-6} y={-6} width={px(lever.length + 12)} height={12} rx={6} fill={ink} />
        {part.bind && (
          <rect
            x={0}
            y={-HIT_RADIUS}
            width={px(lever.length)}
            height={2 * HIT_RADIUS}
            fill="transparent"
          />
        )}
      </g>
      <circle cx={at.a[0]} cy={at.a[1]} r={9} fill={ink} />
    </>
  );
}

function Meter({ part, at, circuit }: { part: PartIR; at: Placed; circuit: CircuitView }) {
  const sceneText = useSceneText();
  const usual = part.kind === 'ammeter' ? 'A' : 'V';
  const shown = part.blind ? `? ${usual}` : meterReading(meterValue(part, circuit), usual);
  const [reading, unit] = shown.split(' ');
  return (
    <>
      <circle r={40 - LINE / 2} fill={SLATE} stroke={SLATE_RIM} strokeWidth={LINE} />
      <g transform={`rotate(${px(-at.angle)})`} textAnchor="middle">
        <text y={0.5} fontSize={19} fontWeight={600} fill={SLATE_INK} className="tabular-nums">
          {sceneText(reading)}
        </text>
        <text y={20} fontSize={12} fill="#a1a1a1">
          {sceneText(unit)}
        </text>
      </g>
    </>
  );
}

function labelSpot(part: PartIR, text: string, at: Placed, others: [V2, V2][], cx: CoordSystem) {
  const gap = at.halfWidth + LABEL_GAP;
  const tex = texOf(text);
  const width = tex ? texWidth(tex) : text.length * 8.5;
  const box = (d: V2) => {
    const [x, y] = along(at.mid, d, gap);
    const x0 = Math.abs(d[0]) > 0.5 ? (d[0] > 0 ? x : x - width) : x - width / 2;
    return { x0, x1: x0 + width, y0: y - 9, y1: y + 9 };
  };
  const inside = (d: V2) => {
    const b = box(d);
    return b.x0 > 2 && b.x1 < cx.W - 2 && b.y0 > 2 && b.y1 < cx.H - 2;
  };
  const clear = (d: V2) => {
    const b = box(d);
    return others.every(([p, q]) =>
      Array.from({ length: 17 }, (_, i) => i / 16).every((t) => {
        const [x, y] = [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t];
        return x < b.x0 - 4 || x > b.x1 + 4 || y < b.y0 - 4 || y > b.y1 + 4;
      })
    );
  };
  const back: V2 = [-at.n[0], -at.n[1]];
  const ways = part.kind === 'switch' ? [back, at.n] : [at.n, back];
  const way = ways.find((d) => inside(d) && clear(d)) ?? ways.find(inside) ?? ways[0];
  const [x, y] = along(at.mid, way, gap);
  const anchor = Math.abs(way[0]) > 0.5 ? (way[0] > 0 ? 'start' : 'end') : 'middle';
  return { x, y: y + 0.35 * LABEL_SIZE, anchor } as const;
}

export function FlatPart({ obj, scope, cx }: PrimProps) {
  const { set, ir } = useScene();
  const part = obj as PartIR;
  const circuit = useCircuit(part);
  const t = useT();
  const at = placePart(part, scope, cx);
  if (!circuit || !at) return null;

  const name = (
    text: string,
    place: { x: number; y: number; anchor: 'start' | 'middle' | 'end' }
  ) => {
    const tex = texOf(text);
    return (
      <Name
        {...place}
        text={tex ?? text}
        tex={tex !== null}
        scope={scope}
        color={INK}
        size={LABEL_SIZE}
      />
    );
  };

  if (part.kind === 'node') {
    const [x, y] = at.a;
    return (
      <g pointerEvents="none">
        <circle cx={x} cy={y} r={6} fill={resolveColor('neutral')} />
        {name(part.label ? interpolate(part.label, scope) : part.id, {
          x: x - 12,
          y: y - 12,
          anchor: 'end',
        })}
      </g>
    );
  }

  const DRAWN: Record<string, () => ReactNode> = {
    lamp: () => <Bulb lit={litOf(circuit, part, brightestLamp(ir))} />,
    battery: () => <Battery at={at} />,
    resistor: () => <Resistor slides={false} />,
    rheostat: () => <Resistor slides />,
    switch: () => <Lever at={at} touch={Boolean(part.bind)} />,
    ammeter: () => <Meter part={part} at={at} circuit={circuit} />,
    voltmeter: () => <Meter part={part} at={at} circuit={circuit} />,
  };
  const label = part.label && interpolate(part.label, scope);
  const others = ir.objects
    .filter((o): o is PartIR => isPart(o) && o !== obj && o.kind !== 'node')
    .filter((o) => circuitOf(o) === circuitOf(part))
    .filter((o) => !o.visibleIf || evalBool(o.visibleIf, scope))
    .map((o) => [o.from, o.to].map((p) => [cx.toX(p[0]), cx.toY(p[1])]) as [V2, V2]);
  const body = (
    <>
      {part.kind === 'switch2' && part.to2 ? (
        <TwoWay part={part} at={at} cx={cx} />
      ) : (
        <g transform={move(at.mid, at.angle, at.size)}>{DRAWN[part.kind]?.()}</g>
      )}
      {label && name(label, labelSpot(part, label, at, others, cx))}
    </>
  );
  if (!part.bind || !part.kind.startsWith('switch')) return <g pointerEvents="none">{body}</g>;

  const on = part.kind === 'switch' ? at.closed : at.thrown;
  const toggle = () => set(part.bind!, !on);
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    e.preventDefault();
    toggle();
  };
  return (
    <g
      role="switch"
      aria-checked={on}
      aria-label={t('scene.switch', { name: isAutoId(part.id) ? '' : part.id }).trim()}
      data-throw={part.kind === 'switch2' ? (at.rested ? 'open' : Number(on)) : undefined}
      tabIndex={0}
      className="look-tap"
      onClick={toggle}
      onKeyDown={onKeyDown}
    >
      {body}
      {part.kind === 'switch' && (
        <circle cx={at.mid[0]} cy={at.mid[1]} r={HIT_RADIUS} fill="transparent" />
      )}
    </g>
  );
}

const LAYERS = [Wires, Flow, Light];

export function CircuitLayers({
  parts,
  scope,
  cx,
  attend,
}: {
  parts: PartIR[];
  scope: Scope;
  cx: CoordSystem;
  attend: (part: PartIR) => string | undefined;
}) {
  return LAYERS.map((Layer, i) => (
    <g key={i} pointerEvents="none">
      {parts.map((part) => {
        const alpha = alphaOf(part, scope);
        return (
          <g
            key={part.id}
            className="scene-obj"
            data-attention={attend(part) === 'dim' ? 'dim' : undefined}
            opacity={alpha ?? undefined}
          >
            <Layer part={part} scope={scope} cx={cx} />
          </g>
        );
      })}
    </g>
  ));
}
