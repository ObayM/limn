import { resolveColor } from '@/engine/colors';
import type { Theme } from '@/engine/look';

export const LINE = 4;
export const DOTS = '0.01 11';
export const DOT_RADIUS = 10;
export const HIT_RADIUS = 26;
export const CARD = 'var(--color-card)';
export const INK = 'var(--look-text)';
export const FAINT = 'var(--look-faint)';
export const SECOND = 'var(--look-second)';
export const GRID = 'var(--look-grid)';
export const AXIS = 'var(--look-axis)';
export const BLUE = 'var(--color-primary-500)';
export const TOUCH = 'var(--look-touch)';
export const CONTACT = '#8a8a8a';
export const SLATE = '#2e2e2e';
export const SLATE_RIM = '#5a5a5a';
export const FACE_INK = '#111111';

const SOLID_FROM = 0.5;
const TINT_FROM = 0.02;
const RIM_FROM = 36;
const OUTLINE_FILL = 0.1;

export const rim = (color: string) => `color-mix(in srgb, ${color} 70%, black)`;

export const isDotted = (style?: string) => style === 'dashed' || style === 'dotted';

export const dots = (style?: string) => (isDotted(style) ? DOTS : undefined);

type Shape = {
  color?: string;
  fill?: string;
  opacity?: number;
  strokeWidth?: number;
  style?: string;
};

export const isSolid = (o: Shape) =>
  !isDotted(o.style) && (o.opacity === undefined || o.opacity >= SOLID_FROM);

export function skinOf(o: Shape, side: number, faint?: number) {
  const color = resolveColor(o.color);
  const inner = o.fill ? resolveColor(o.fill) : color;
  if (faint === undefined && isSolid(o)) {
    const rimmed = side >= RIM_FROM;
    const slate = rimmed && !o.fill && o.color === 'neutral' && o.opacity === undefined;
    return {
      fill: slate ? SLATE : inner,
      fillOpacity: 1,
      edge: !rimmed ? undefined : slate ? SLATE_RIM : o.fill ? color : rim(color),
    };
  }
  const tinted = faint === undefined && (o.opacity ?? 0) > TINT_FROM;
  const outlined = tinted && !isDotted(o.style) ? (o.strokeWidth ?? 0) > 0 : o.strokeWidth !== 0;
  return {
    fill: inner,
    fillOpacity: tinted
      ? Math.min(0.34, Math.max(0.1, o.opacity! * 1.3))
      : (o.opacity ?? faint ?? OUTLINE_FILL),
    edge: outlined ? color : undefined,
  };
}

const LIGHT_FACES: Record<Theme, string[]> = {
  dark: [
    'primary',
    'accent',
    'success',
    'danger',
    'warning',
    'neutral',
    'current',
    'voltage',
    'resistance',
    'charge',
    'field',
  ],
  light: ['primary', 'accent', 'danger', 'warning', 'current', 'voltage', 'charge', 'field'],
};

export function isLightFace(o: Shape, side: number, theme: Theme): boolean {
  const { fill } = skinOf(o, side);
  if (fill === SLATE) return false;
  const hex = fill.match(/^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i);
  if (!hex) return LIGHT_FACES[theme].includes(o.fill ?? o.color ?? 'primary');
  const parts = hex.slice(1).map((h) => parseInt(h, 16));
  return Math.max(...parts) + Math.min(...parts) >= 255;
}
