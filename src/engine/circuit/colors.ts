export const DEAD = 'var(--color-neutral-300)';

export function potentialColor(v: number | undefined, vmax: number, short: boolean): string {
  if (v === undefined || !Number.isFinite(v) || short) return DEAD;
  const t = Math.round(Math.max(0, Math.min(1, v / vmax)) * 100);
  return `color-mix(in oklch, var(--scene-danger) ${t}%, var(--scene-primary))`;
}
