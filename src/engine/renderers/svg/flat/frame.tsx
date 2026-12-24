import { shortNum } from '@/engine/format';
import { useSceneText } from '@/engine/artex/context';
import type { SceneIR } from '@/engine/ir/types';
import type { CoordSystem } from '@/engine/renderers/svg/types';
import { PLOT_PAD, px } from '@/engine/renderers/svg/coords';
import { withMinus, type Anchor } from './Name';
import { AXIS, FAINT, GRID, SECOND } from './skin';

const TICK = 12;
const TICK_CHAR = 7;
const CHART_LEFT = 28;
const CHART_TOP = 42;
const CATEGORY_BELOW = 28;
const CATEGORY_ROW = 14;
const CATEGORY_TITLE = 18;

type Span = [number, number];
type Title = { name?: string; unit?: string };
type Tick = { x: number; y: number; text: string; anchor: Anchor; title?: boolean };

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const crisp = (v: number) => Math.round(v - 0.5) + 0.5;

export function flatHeight(space: SceneIR['space'], W: number): number {
  const { xDomain, yDomain, aspect, fitHeight } = space;
  const tall = yDomain ? (yDomain[1] - yDomain[0]) / (xDomain[1] - xDomain[0]) : 0;
  if (space.type === 'numberline') return 112;
  if (space.type === 'space3') return clamp(Math.round(W * 0.55), 240, 360);
  if (fitHeight) return Math.max(96, Math.round((W - 2 * PLOT_PAD) * tall + 2 * PLOT_PAD));
  if (aspect === 'equal') return clamp(Math.round(W * tall), 220, 460);
  return clamp(Math.round(W * 0.42), 200, 330);
}

function stops([lo, hi]: Span, step: number): number[] {
  const out: number[] = [];
  for (let t = Math.ceil(lo / step) * step; t <= hi + step * 1e-9; t += step)
    out.push(Math.abs(t) < step * 1e-6 ? 0 : t);
  return out;
}

export function niceStep(span: Span, most: number): number {
  const pow = 10 ** Math.floor(Math.log10((span[1] - span[0]) / most));
  return ([1, 2, 5, 10, 20, 50].find((m) => stops(span, m * pow).length <= most) ?? 100) * pow;
}

export function tickText(v: number, step: number): string {
  const digits = clamp(-Math.floor(Math.log10(step)) + 1, 0, 12);
  return withMinus(shortNum(Number(v.toFixed(digits))));
}

const titleOf = ({ name, unit }: Title) => [name, unit && `(${unit})`].filter(Boolean).join(' ');

export function flatFrame(space: SceneIR['space'], x: Span, y: Span, W: number, H: number) {
  const { xTicks, xAxis, yAxis, grid } = space;
  const chart = Boolean(space.chart || xTicks);
  const axes = space.axes !== false;
  const [sx, sy] = [niceStep(x, W < 420 ? 4 : 6), niceStep(y, H < 260 ? 4 : 6)];
  const widest = Math.max(0, ...stops(y, sy).map((t) => tickText(t, sy).length * TICK_CHAR));
  const left = chart ? Math.max(CHART_LEFT, widest + 14) : grid && x[0] >= 0 ? 40 : PLOT_PAD;
  const slot = (W - left - PLOT_PAD) / (x[1] - x[0]);
  const rows = xTicks?.some((t) => t.label.length * TICK_CHAR > slot - 6) ? 2 : 1;
  const below = chart
    ? CATEGORY_BELOW + (rows - 1) * CATEGORY_ROW + (xAxis ? CATEGORY_TITLE : 0)
    : grid && y[0] >= 0
      ? 28
      : PLOT_PAD;
  const top = chart && yAxis ? CHART_TOP : PLOT_PAD;
  const [right, bottom] = [W - PLOT_PAD, H - below];
  const [innerW, innerH] = [right - left, bottom - top];
  const equal = space.aspect === 'equal';
  const fit = Math.min(innerW / (x[1] - x[0]), innerH / (y[1] - y[0]));
  const kx = equal ? fit : innerW / (x[1] - x[0]);
  const ky = equal ? fit : innerH / (y[1] - y[0]);
  const padX = left + (innerW - kx * (x[1] - x[0])) / 2;
  const padY = below + (innerH - ky * (y[1] - y[0])) / 2;
  const toX = (v: number) => px(padX + (v - x[0]) * kx);
  const toY = (v: number) => px(H - padY - (v - y[0]) * ky);
  const [ax, ay] = [toX(clamp(0, ...x)), toY(clamp(0, ...y))];
  const cx: CoordSystem = {
    toX,
    toY,
    fromX: (v) => x[0] + (v - padX) / kx,
    fromY: (v) => y[0] + (H - padY - v) / ky,
    W,
    H,
    xDomain: x,
    yDomain: y,
    round: !axes,
    axes: axes ? [ax, ay] : undefined,
  };

  const gridLines: string[] = [];
  const axisLines: string[] = [];
  const ticks: Tick[] = [];
  if (grid || chart) {
    const yRight = !chart && ax < 30;
    const xAt = chart ? bottom + 18 : ay <= H - 22 ? ay + 18 : ay - 8;
    const yAt = chart ? left - 8 : yRight ? ax + 8 : ax - 8;
    for (const t of xTicks ? [] : stops(x, sx)) {
      if (grid) gridLines.push(`M${crisp(toX(t))} ${top}V${bottom}`);
      if (t || chart) ticks.push({ x: toX(t), y: xAt, text: tickText(t, sx), anchor: 'middle' });
    }
    for (const t of stops(y, sy)) {
      if (grid) gridLines.push(`M${left} ${crisp(toY(t))}H${right}`);
      const anchor = yRight ? 'start' : 'end';
      if (t || chart) ticks.push({ x: yAt, y: toY(t) + 4, text: tickText(t, sy), anchor });
    }
  }
  if (axes && (chart || (x[0] <= 0 && x[1] >= 0))) axisLines.push(`M${crisp(ax)} ${bottom}V${top}`);
  if (axes && (chart || (y[0] <= 0 && y[1] >= 0))) axisLines.push(`M${left} ${crisp(ay)}H${right}`);

  const most = Math.max(2, Math.floor((rows * slot - 6) / TICK_CHAR));
  xTicks?.forEach(({ x: at, label }, k) =>
    ticks.push({
      x: toX(at),
      y: toY(y[0]) + 17 + (k % rows) * CATEGORY_ROW,
      text: label.length > most ? `${label.slice(0, most - 1)}…` : label,
      anchor: 'middle',
    })
  );
  const title = true;
  if (xAxis)
    ticks.push(
      chart
        ? { x: (left + right) / 2, y: H - 6, text: titleOf(xAxis), anchor: 'middle', title }
        : {
            x: right - 4,
            y: ay - top >= 24 ? ay - 10 : ay + 24,
            text: titleOf(xAxis),
            anchor: 'end',
            title,
          }
    );
  if (yAxis) {
    const beside = ax < right - 80;
    ticks.push(
      chart
        ? { x: 8, y: 22, text: titleOf(yAxis), anchor: 'start', title }
        : {
            x: beside ? ax + 12 : ax - 12,
            y: top + 10,
            text: titleOf(yAxis),
            anchor: beside ? 'start' : 'end',
            title,
          }
    );
  }
  return { cx, drawn: { grid: gridLines.join(''), axes: axisLines.join(''), ticks } };
}

export function flatLine(
  [lo, hi]: Span,
  xAxis: Title | undefined,
  W: number,
  H: number,
  toX: (x: number) => number
) {
  const mid = crisp(H / 2);
  const step = niceStep([lo, hi], clamp(Math.floor(W / 110), 4, 10));
  const at = stops([lo, hi], step);
  const ticks = at.map(
    (t): Tick => ({
      x: toX(t),
      y: mid + 22,
      text: tickText(t, step),
      anchor: 'middle',
    })
  );
  if (xAxis)
    ticks.push({ x: W - 8, y: mid - 14, text: titleOf(xAxis), anchor: 'end', title: true });
  return {
    grid: '',
    axes: `M0 ${mid}H${W}${at.map((t) => `M${crisp(toX(t))} ${mid - 5}v10`).join('')}`,
    ticks,
  };
}

export function FlatAxes({ grid, axes, ticks }: { grid: string; axes: string; ticks: Tick[] }) {
  const sceneText = useSceneText();
  return (
    <>
      <path d={grid} stroke={GRID} />
      <path d={axes} stroke={AXIS} />
      {ticks.map((t, i) => (
        <text
          key={i}
          x={t.x}
          y={t.y}
          textAnchor={t.anchor}
          fontSize={TICK}
          fill={t.title ? SECOND : FAINT}
          className="tabular-nums"
        >
          {sceneText(t.text)}
        </text>
      ))}
    </>
  );
}
