import { AXIS_LABEL, STROKE } from '@/engine/colors';

const FILL_OPACITY: Record<string, number> = {
  area: 0.15,
  rect: 0.15,
  circle: 0.15,
  polygon: 0.15,
  polygon3: 0.22,
  plane3: 0.18,
};

export function contextual<T extends Record<string, any>>(obj: T): T {
  if (!obj.context) return obj;
  const fill = FILL_OPACITY[obj.type];
  const next: Record<string, unknown> = {
    ...obj,
    color: 'neutral',
    strokeWidth: STROKE.hairline,
  };
  if ('fill' in next) delete next.fill;
  if (fill !== undefined) next.opacity = ((obj as { opacity?: number }).opacity ?? fill) / 2;
  return next as T;
}

export const ink = (obj: { context?: boolean }, color: string) =>
  obj.context ? AXIS_LABEL : color;
