import { evalNumber } from '@/engine/runtime/eval';
import { resolveColor } from '@/engine/colors';
import { ink } from '@/engine/renderers/svg/context';
import type { PrimProps } from '@/engine/renderers/svg/types';
import { FONT_U, labelParts, symbolOf, labelBox } from '@/engine/chem/draw';

export default function Atom({ obj, scope, cx }: PrimProps) {
  const x = evalNumber(obj.x, scope);
  const y = evalNumber(obj.y, scope);
  const unit = evalNumber(obj.unit, scope);
  const px = cx.toX(x);
  const py = cx.toY(y);
  const bond = Math.abs(cx.toX(x + unit) - px);
  if (![px, py, bond].every(Number.isFinite)) return null;
  const font = FONT_U * bond;
  const first = labelBox(symbolOf(obj.text)).left;
  const color = ink(obj, resolveColor(obj.color));
  const lift = { base: 0, sub: 0.2, sup: -0.4 };
  const parts = labelParts(obj.text);
  return (
    <text
      x={px - first * font}
      y={py + 0.36 * font}
      direction="ltr"
      style={{ unicodeBidi: 'isolate' }}
      fontSize={font}
      fontWeight={500}
      fill={color}
    >
      {parts.map((p, i) => {
        const dy = (lift[p.kind] - (i ? lift[parts[i - 1].kind] : 0)) * font;
        return (
          <tspan key={i} dy={dy || undefined} fontSize={p.kind === 'base' ? undefined : font * 0.7}>
            {p.s}
          </tspan>
        );
      })}
    </text>
  );
}
