import { evalNumber } from '@/engine/runtime/eval';
import { resolveColor } from '@/engine/colors';
import type { PrimProps } from '@/engine/renderers/svg/types';
import { EDGE, wrapWords } from '@/engine/renderers/svg/textFit';
import Atom from '@/engine/renderers/svg/primitives/Atom';
import Highlight from '@/engine/renderers/svg/primitives/Highlight';
import Tube from '@/engine/renderers/svg/primitives/Tube';
import Name from './Name';
import { FACE_INK, INK } from './skin';

const GLYPH = 0.62;
const FIT_GAP = 4;
const FIT_MIN = 8;
const ATOM_FIT = 0.92;

export function labelSize(obj: any, cx: PrimProps['cx']): number {
  const asked = obj.fontSize;
  const size = asked ? (asked <= 12 ? 14 : Math.max(16, asked)) : obj.tex ? 19 : 16;
  if (!obj.fit || obj.tex) return size;
  const room = Math.abs(cx.toX(obj.fit.w) - cx.toX(0)) - FIT_GAP;
  return Math.max(FIT_MIN, Math.min(size, room / (obj.fit.chars * GLYPH)));
}

export function FlatLabel({ obj, scope, cx }: PrimProps) {
  const x = cx.toX(evalNumber(obj.x, scope));
  const y = cx.toY(evalNumber(obj.y, scope));
  if (![x, y].every(Number.isFinite)) return null;
  const size = labelSize(obj, cx);
  return (
    <Name
      x={x}
      y={y}
      text={obj.text}
      scope={scope}
      tex={obj.tex}
      size={size}
      anchor={obj.anchor}
      color={obj.onFace ? FACE_INK : obj.color ? resolveColor(obj.color) : INK}
      halo={!obj.onFace}
      wrap={(shown) => wrapWords(shown, size, cx.W - 2 * EDGE)}
    />
  );
}

export const FlatAtom = (props: PrimProps) => {
  const unit = evalNumber(props.obj.unit, props.scope) * ATOM_FIT;
  return <Atom {...props} obj={{ ...props.obj, unit }} />;
};

export const FlatHighlight = (props: PrimProps) => (
  <Highlight {...props} obj={{ color: 'neutral', opacity: 0.1, ...props.obj }} />
);

export const FlatTube = (props: PrimProps) => (
  <g className="look-tube">
    <Tube {...props} />
  </g>
);
