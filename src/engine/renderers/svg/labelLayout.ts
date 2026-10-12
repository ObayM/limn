import { px } from './coords';

export type Box = { x: number; y: number; w: number; h: number };

const LEADING = 0.4;
const SIDE = 4;

const inside = (at: number, size: number, max: number) =>
  size >= max ? -at : Math.max(0, -at) + Math.min(0, max - at - size);

const overlap = (a: Box, b: Box) =>
  Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x) > SIDE &&
  Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y) > LEADING * Math.min(a.h, b.h);

export function placeLabels(boxes: Box[], W: number, H: number): [number, number][] {
  const placed: Box[] = [];
  return boxes.map((box) => {
    const x = box.x + inside(box.x, box.w, W);
    const y = box.y + inside(box.y, box.h, H);
    const clear = (dir: 1 | -1) => {
      let at = y;
      for (let n = 0; n <= placed.length; n++) {
        const hit = placed.find((other) => overlap({ ...box, x, y: at }, other));
        if (!hit) break;
        at = dir > 0 ? hit.y + hit.h : hit.y - box.h;
      }
      return at;
    };
    const down = clear(1);
    const up = clear(-1);
    const fits = (at: number) => at >= 0 && at + box.h <= H;
    const nearer = down - y <= y - up ? down : up;
    const to = fits(nearer) ? nearer : fits(down) ? down : fits(up) ? up : nearer;
    placed.push({ ...box, x, y: to });
    return [x - box.x, to - box.y];
  });
}

const shifts = new WeakMap<Element, [number, number]>();

export function layoutLabels(svg: SVGSVGElement, W: number, H: number) {
  const frame = svg.getBoundingClientRect();
  if (!frame.width) return;
  const k = W / frame.width;
  const labels = [...svg.querySelectorAll<SVGGraphicsElement>('[data-label]')].filter(
    (el) => !el.closest('[data-ghost]')
  );
  const boxes = labels.map((el) => {
    const [dx, dy] = shifts.get(el) ?? [0, 0];
    const r = (el.querySelector('[data-label-box]') ?? el).getBoundingClientRect();
    return {
      x: (r.left - frame.left) * k - dx,
      y: (r.top - frame.top) * k - dy,
      w: r.width * k,
      h: r.height * k,
    };
  });
  placeLabels(boxes, W, H).forEach(([x, y], i) => {
    const el = labels[i];
    const next: [number, number] = boxes[i].w ? [px(x), px(y)] : [0, 0];
    const [dx, dy] = shifts.get(el) ?? [0, 0];
    if (next[0] === dx && next[1] === dy) return;
    shifts.set(el, next);
    if (next[0] || next[1]) el.setAttribute('transform', `translate(${next[0]} ${next[1]})`);
    else el.removeAttribute('transform');
  });
}
