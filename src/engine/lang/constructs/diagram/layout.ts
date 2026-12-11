export type Pt = [number, number];
export type Direction = 'down' | 'right';
export type Edge = [number, number];

export interface Placed {
  centers: Pt[];
  paths: Pt[][];
}

const BOX_GAP = 28;
const LANE_GAP = 14;
export const BAND_GAP = 56;
const CLEAR = 3;
const TURN_GAP = 8;

export function clip(c: Pt, toward: Pt, w: number, h: number, margin = CLEAR): Pt {
  const dx = toward[0] - c[0];
  const dy = toward[1] - c[1];
  const t = Math.min(
    dx ? (w / 2 + margin) / Math.abs(dx) : Infinity,
    dy ? (h / 2 + margin) / Math.abs(dy) : Infinity
  );
  return [c[0] + dx * t, c[1] + dy * t];
}

function reversedEdges(n: number, edges: Edge[]): boolean[] {
  const rev = edges.map(() => false);
  const state = new Array(n).fill(0);
  const visit = (u: number) => {
    state[u] = 1;
    edges.forEach(([a, b], i) => {
      if (a !== u) return;
      if (state[b] === 1) rev[i] = true;
      else if (state[b] === 0) visit(b);
    });
    state[u] = 2;
  };
  const hasIn = (v: number) => edges.some(([, b]) => b === v);
  for (let v = 0; v < n; v++) if (!hasIn(v) && !state[v]) visit(v);
  for (let v = 0; v < n; v++) if (!state[v]) visit(v);
  return rev;
}

export function boxLayers(n: number, edges: Edge[]): number[] {
  const rev = reversedEdges(n, edges);
  return layersOf(
    n,
    edges.map(([a, b], i): Edge => (rev[i] ? [b, a] : [a, b]))
  );
}

function layersOf(n: number, dag: Edge[]): number[] {
  const layer = new Array(n).fill(0);
  for (let pass = 0; pass < n; pass++)
    for (const [a, b] of dag) layer[b] = Math.max(layer[b], layer[a] + 1);
  for (let v = 0; v < n; v++) {
    if (dag.some(([, b]) => b === v)) continue;
    const below = dag.filter(([a]) => a === v).map(([, b]) => layer[b]);
    if (below.length) layer[v] = Math.min(...below) - 1;
  }
  const top = Math.min(...layer);
  return layer.map((l) => l - top);
}

function crossings(order: number[][], links: Edge[], pos: number[], layerOf: number[]): number {
  let count = 0;
  for (let i = 0; i + 1 < order.length; i++) {
    const between = links.filter(([a]) => layerOf[a] === i);
    for (let p = 0; p < between.length; p++)
      for (let q = p + 1; q < between.length; q++) {
        const [a1, b1] = between[p];
        const [a2, b2] = between[q];
        if ((pos[a1] - pos[a2]) * (pos[b1] - pos[b2]) < 0) count++;
      }
  }
  return count;
}

function isotonic(target: number[], weight: number[]): number[] {
  const blocks: { sum: number; w: number; n: number }[] = [];
  target.forEach((t, i) => {
    blocks.push({ sum: t * weight[i], w: weight[i], n: 1 });
    while (blocks.length > 1) {
      const b = blocks[blocks.length - 1];
      const a = blocks[blocks.length - 2];
      if (a.sum / a.w <= b.sum / b.w) break;
      blocks.splice(-2, 2, { sum: a.sum + b.sum, w: a.w + b.w, n: a.n + b.n });
    }
  });
  return blocks.flatMap((b) => new Array(b.n).fill(b.sum / b.w));
}

export function layered(
  n: number,
  edges: Edge[],
  box: { w: number; h: number },
  dir: Direction,
  gap: number,
  bands = 1
): Placed {
  const rev = reversedEdges(n, edges);
  const dag = edges.map(([a, b], i): Edge => (rev[i] ? [b, a] : [a, b]));
  const layerOf = layersOf(n, dag);
  const isBox: boolean[] = new Array(n).fill(true);
  const links: Edge[] = [];
  const chains = dag.map(([a, b]) => {
    const chain = [a];
    for (let l = layerOf[a] + 1; l < layerOf[b]; l++) {
      const d = isBox.length;
      isBox.push(false);
      layerOf.push(l);
      chain.push(d);
    }
    chain.push(b);
    for (let i = 0; i + 1 < chain.length; i++) links.push([chain[i], chain[i + 1]]);
    return chain;
  });
  const count = isBox.length;
  const depth = Math.max(...layerOf) + 1;
  const order: number[][] = Array.from({ length: depth }, () => []);
  for (let v = 0; v < count; v++) order[layerOf[v]].push(v);

  const pos = new Array(count).fill(0);
  const index = () => order.forEach((row) => row.forEach((v, i) => (pos[v] = i)));
  index();
  const ups = (v: number) => links.filter(([, b]) => b === v).map(([a]) => a);
  const downs = (v: number) => links.filter(([a]) => a === v).map(([, b]) => b);
  let best = order.map((row) => [...row]);
  let fewest = crossings(order, links, pos, layerOf);
  for (let iter = 0; iter < 16 && fewest > 0; iter++) {
    const down = iter % 2 === 0;
    const rows = down ? order.keys() : [...order.keys()].reverse();
    for (const l of rows) {
      const centre = (v: number) => {
        const near = down ? ups(v) : downs(v);
        return near.length ? near.reduce((s, u) => s + pos[u], 0) / near.length : pos[v];
      };
      const keyed = order[l].map((v) => [centre(v), pos[v], v]);
      keyed.sort((p, q) => p[0] - q[0] || p[1] - q[1]);
      order[l] = keyed.map((k) => k[2]);
      order[l].forEach((v, i) => (pos[v] = i));
    }
    const now = crossings(order, links, pos, layerOf);
    if (now < fewest) {
      fewest = now;
      best = order.map((row) => [...row]);
    }
  }
  order.splice(0, order.length, ...best);
  index();

  const across = dir === 'down' ? box.w : box.h;
  const along = dir === 'down' ? box.h : box.w;
  const extent = (v: number) => (isBox[v] ? across : 0);
  const sep = (a: number, b: number) =>
    (extent(a) + extent(b)) / 2 + (isBox[a] && isBox[b] ? BOX_GAP : LANE_GAP);
  const x = new Array(count).fill(0);
  for (const row of order) {
    let at = 0;
    row.forEach((v, i) => {
      if (i) at += sep(row[i - 1], v);
      x[v] = at;
    });
    const mid = at / 2;
    row.forEach((v) => (x[v] -= mid));
  }
  const settle = (row: number[], want: number[]) => {
    const offset = [0];
    for (let i = 1; i < row.length; i++) offset.push(offset[i - 1] + sep(row[i - 1], row[i]));
    const fit = isotonic(
      want.map((w, i) => w - offset[i]),
      row.map((v) => (isBox[v] ? 1 : 2))
    );
    row.forEach((v, i) => (x[v] = fit[i] + offset[i]));
  };
  const pull = (a: number, b: number) => (downs(a).length === 1 && ups(b).length === 1 ? 4 : 1);
  for (let iter = 0; iter < 24; iter++) {
    const mode = iter < 12 ? iter % 3 : 2;
    for (const row of order)
      settle(
        row,
        row.map((v) => {
          const near = [
            ...(mode !== 1 ? ups(v).map((u) => [u, pull(u, v)]) : []),
            ...(mode !== 0 ? downs(v).map((u) => [u, pull(v, u)]) : []),
          ];
          const total = near.reduce((t, [, w]) => t + w, 0);
          return total ? near.reduce((t, [u, w]) => t + x[u] * w, 0) / total : x[v];
        })
      );
  }
  for (const row of order)
    settle(
      row,
      row.map((v) => {
        const [u] = ups(v);
        return ups(v).length === 1 && downs(u).length === 1 ? x[u] : x[v];
      })
    );

  const per = Math.ceil(depth / bands);
  const bandOf = (v: number) => Math.floor(layerOf[v] / per);
  const shift: number[] = [];
  let edge = 0;
  for (let b = 0; b < bands; b++) {
    const own = [...Array(count).keys()].filter((v) => bandOf(v) === b);
    if (!own.length) continue;
    const lo = Math.min(...own.map((v) => x[v] - extent(v) / 2));
    const hi = Math.max(...own.map((v) => x[v] + extent(v) / 2));
    shift[b] = edge - lo;
    edge += hi - lo + BAND_GAP;
  }
  const at = (v: number): Pt => {
    const step = layerOf[v] - bandOf(v) * per;
    const row = bandOf(v) % 2 ? per - 1 - step : step;
    const main = row * (along + gap) + along / 2;
    const side = x[v] + (shift[bandOf(v)] ?? 0);
    return dir === 'down' ? [side, main] : [main, side];
  };
  const centers = Array.from({ length: n }, (_, v) => at(v));
  const mainOf = (p: Pt) => (dir === 'down' ? p[1] : p[0]);
  const sideOf = (p: Pt) => (dir === 'down' ? p[0] : p[1]);
  const blocked = (a: Pt, b: Pt) =>
    centers.some(
      (c) =>
        mainOf(c) === mainOf(a) &&
        Math.min(sideOf(a), sideOf(b)) < sideOf(c) &&
        sideOf(c) < Math.max(sideOf(a), sideOf(b))
    );
  const nudge = (p: Pt, k: number): Pt =>
    dir === 'down' ? [p[0] + k * TURN_GAP, p[1]] : [p[0], p[1] + k * TURN_GAP];
  const away = (p: Pt, band: number, k: number): Pt => {
    const reach = (band % 2 ? -1 : 1) * ((along + gap) / 2 + k * TURN_GAP);
    return dir === 'down' ? [p[0], p[1] + reach] : [p[0] + reach, p[1]];
  };
  const turns = new Map<number, number>();
  const paths = chains.map((chain, i) => {
    const pts: Pt[] = [at(chain[0])];
    chain.slice(1).forEach((v, j) => {
      const u = chain[j];
      if (bandOf(u) === bandOf(v) || !blocked(at(u), at(v))) {
        pts.push(at(v));
        return;
      }
      const k = turns.get(bandOf(u)) ?? 0;
      turns.set(bandOf(u), k + 1);
      const from = u < n ? nudge(at(u), k) : at(u);
      const to = v < n ? nudge(at(v), k) : at(v);
      pts[pts.length - 1] = from;
      pts.push(away(from, bandOf(u), k), away(to, bandOf(u), k), to);
    });
    if (rev[i]) pts.reverse();
    return ends(pts, box);
  });
  return { centers, paths: spread(edges, paths) };
}

function ends(pts: Pt[], box: { w: number; h: number }): Pt[] {
  const out = [...pts];
  out[0] = clip(pts[0], pts[1], box.w, box.h);
  out[out.length - 1] = clip(pts[pts.length - 1], pts[pts.length - 2], box.w, box.h);
  return out;
}

function spread(edges: Edge[], paths: Pt[][]): Pt[][] {
  return paths.map((pts, i) => {
    const [a, b] = edges[i];
    if (!edges.some(([p, q]) => p === b && q === a)) return pts;
    const [x0, y0] = pts[0];
    const [x1, y1] = pts[pts.length - 1];
    const len = Math.hypot(x1 - x0, y1 - y0) || 1;
    const nx = (-(y1 - y0) / len) * 6;
    const ny = ((x1 - x0) / len) * 6;
    return pts.map(([x, y]): Pt => [x + nx, y + ny]);
  });
}

export function ring(
  loop: number[],
  edges: Edge[],
  box: { w: number; h: number },
  squash: number
): Placed {
  const n = loop.length;
  const angle = (i: number) => -Math.PI / 2 + (2 * Math.PI * i) / n;
  const place = (s: number): Pt[] =>
    loop.map((_, i) => [s * Math.cos(angle(i)), s * squash * Math.sin(angle(i))]);
  const fits = (pts: Pt[]) =>
    pts.every((p, i) =>
      pts.every((q, j) => {
        if (j <= i) return true;
        const apart =
          Math.abs(p[0] - q[0]) >= box.w + BOX_GAP || Math.abs(p[1] - q[1]) >= box.h + BOX_GAP;
        if (!apart) return false;
        if (j !== i + 1 && !(i === 0 && j === n - 1)) return true;
        const a = clip(p, q, box.w, box.h, 0);
        const b = clip(q, p, box.w, box.h, 0);
        return Math.hypot(a[0] - b[0], a[1] - b[1]) >= 30;
      })
    );
  let s = 20;
  while (!fits(place(s))) s += 4;
  const pts = place(s);
  const centers: Pt[] = new Array(n);
  loop.forEach((v, i) => (centers[v] = pts[i]));
  const paths = edges.map(([a, b]): Pt[] => [
    clip(centers[a], centers[b], box.w, box.h),
    clip(centers[b], centers[a], box.w, box.h),
  ]);
  return { centers, paths };
}
