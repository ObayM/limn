export function partialPerimeter(pts: number[][], k: number): string {
  const ring = [...pts, pts[0]];
  const lens = ring.slice(1).map((p, i) => Math.hypot(p[0] - ring[i][0], p[1] - ring[i][1]));
  let left = lens.reduce((a, b) => a + b, 0) * k;
  const out = [ring[0]];
  for (let i = 0; i < lens.length && left > 0; i++) {
    const t = Math.min(1, left / (lens[i] || 1));
    const [ax, ay] = ring[i];
    const [bx, by] = ring[i + 1];
    out.push([ax + (bx - ax) * t, ay + (by - ay) * t]);
    left -= lens[i];
  }
  return out.map((p) => p.join(',')).join(' ');
}
