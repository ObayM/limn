type Tick = (dt: number) => void;

const ticks = new Set<Tick>();
let raf: number | null = null;
let last = 0;

function loop(now: number) {
  const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
  last = now;
  for (const tick of ticks) tick(dt);
  raf = ticks.size ? requestAnimationFrame(loop) : null;
}

export function onFrame(tick: Tick): () => void {
  ticks.add(tick);
  if (raf == null) {
    last = performance.now();
    raf = requestAnimationFrame(loop);
  }
  return () => {
    ticks.delete(tick);
    if (!ticks.size && raf != null) {
      cancelAnimationFrame(raf);
      raf = null;
    }
  };
}

export function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined') return false;
  return window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
}
