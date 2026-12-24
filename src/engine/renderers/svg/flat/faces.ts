import type { Theme } from '@/engine/look';
import type { Scope } from '@/engine/ir/types';
import { evalNumber, interpolate } from '@/engine/runtime/eval';
import type { CoordSystem } from '@/engine/renderers/svg/types';
import { holds, outlineOf, sideOf, type Pt } from './geometry';
import { labelSize } from './labels';
import { isLightFace, isSolid } from './skin';

type Drawn = Record<string, any>;

const FACES = new Set(['rect', 'circle', 'polygon']);
const GLYPH = 0.55;

function middleOf(o: Drawn, scope: Scope, cx: CoordSystem): Pt {
  const size = labelSize(o, cx);
  const width = interpolate(o.text, scope).length * size * GLYPH;
  const shift = o.anchor === 'start' ? width / 2 : o.anchor === 'end' ? -width / 2 : 0;
  return [cx.toX(evalNumber(o.x, scope)) + shift, cx.toY(evalNumber(o.y, scope)) - 0.35 * size];
}

export function markFaces(objects: Drawn[], scope: Scope, cx: CoordSystem, theme: Theme): Drawn[] {
  const faces = objects.map((o) => {
    const outline = FACES.has(o.type) && isSolid(o) ? outlineOf(o, scope, cx) : null;
    return outline && isLightFace(o, sideOf(outline), theme) ? outline : null;
  });
  return objects.map((o, i) => {
    if (o.type !== 'label' || o.color) return o;
    const middle = middleOf(o, scope, cx);
    const onFace = faces.slice(0, i).some((face) => face && holds(face, middle));
    return onFace ? { ...o, onFace } : o;
  });
}

export function farFade(depths: number[]) {
  const [far, near] = [Math.min(...depths), Math.max(...depths)];
  return (d: number) => (near > far ? 0.4 + (0.6 * (d - far)) / (near - far) : 1);
}
