import { interpolate } from '@/engine/runtime/eval';
import type { Scope } from '@/engine/ir/types';
import { withMinus } from './Name';

type Named = Record<string, any>;

export function readoutOf(objects: readonly Named[]): Named | undefined {
  return (
    objects.find((o) => o.type.startsWith('point') && o.draggable && o.label) ??
    objects.find((o) => o.type === 'label3' && o.fixed)
  );
}

export const readoutText = (o: Named, scope: Scope) =>
  withMinus(interpolate(o.label ?? o.text, scope));
