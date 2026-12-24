import { evalNumber } from '@/engine/runtime/eval';
import type { Scope } from '@/engine/ir/types';
import type { CoordSystem } from '@/engine/renderers/svg/types';
import { rotateAbout } from '@/engine/renderers/svg/primitives/rotate';

export type Pt = [number, number];

export type Outline =
  | { kind: 'box'; x: number; y: number; w: number; h: number }
  | { kind: 'ring'; x: number; y: number; rx: number; ry: number }
  | { kind: 'path'; points: Pt[] };

const finite = (...n: number[]) => n.every(Number.isFinite);

function turned(points: Pt[], degrees: number, cx: CoordSystem): Outline | null {
  const [ox, oy] = points[0] ?? [0, 0];
  const out = points.map(([x, y]): Pt => {
    const [rx, ry] = rotateAbout(x, y, ox, oy, degrees);
    return [cx.toX(rx), cx.toY(ry)];
  });
  return out.length && finite(...out.flat()) ? { kind: 'path', points: out } : null;
}

export function outlineOf(obj: any, scope: Scope, cx: CoordSystem): Outline | null {
  const n = (key: string) => evalNumber(obj[key], scope);
  const turn = obj.rotate == null ? 0 : n('rotate');
  if (obj.type === 'polygon')
    return turned(
      obj.points.map((p: never[]): Pt => [evalNumber(p[0], scope), evalNumber(p[1], scope)]),
      turn,
      cx
    );
  const [x, y] = [n('x'), n('y')];
  if (obj.type === 'circle') {
    const [px, py] = [cx.toX(x), cx.toY(y)];
    const across = Math.abs(cx.toX(x + n('r')) - px);
    const tall = Math.abs(cx.toY(y + n('r')) - py);
    if (!finite(px, py, across, tall)) return null;
    const even = Math.sqrt(across * tall);
    return { kind: 'ring', x: px, y: py, rx: cx.round ? even : across, ry: cx.round ? even : tall };
  }
  const [w, h] = [n('w'), n('h')];
  if (turn)
    return turned(
      [
        [x, y],
        [x + w, y],
        [x + w, y + h],
        [x, y + h],
      ],
      turn,
      cx
    );
  const xs = [cx.toX(x), cx.toX(x + w)];
  const ys = [cx.toY(y), cx.toY(y + h)];
  if (!finite(...xs, ...ys)) return null;
  return {
    kind: 'box',
    x: Math.min(...xs),
    y: Math.min(...ys),
    w: Math.abs(xs[1] - xs[0]),
    h: Math.abs(ys[1] - ys[0]),
  };
}

export function sideOf(o: Outline): number {
  if (o.kind === 'box') return Math.min(o.w, o.h);
  if (o.kind === 'ring') return 2 * Math.min(o.rx, o.ry);
  const span = (k: 0 | 1) => {
    const all = o.points.map((p) => p[k]);
    return Math.max(...all) - Math.min(...all);
  };
  return Math.min(span(0), span(1));
}

export function holds(o: Outline, [x, y]: Pt): boolean {
  if (o.kind === 'box') return x >= o.x && x <= o.x + o.w && y >= o.y && y <= o.y + o.h;
  if (o.kind === 'ring') return ((x - o.x) / o.rx) ** 2 + ((y - o.y) / o.ry) ** 2 <= 1;
  return o.points.reduce((inside, [ax, ay], i) => {
    const [bx, by] = o.points[(i + 1) % o.points.length];
    const crosses = ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax;
    return crosses ? !inside : inside;
  }, false);
}
