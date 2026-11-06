import katex from 'katex';
import { evalNumber, interpolate } from '@/engine/runtime/eval';
import { resolveColor, LABEL_HALO, texColors, themeTex } from '@/engine/colors';
import { ink } from '@/engine/renderers/svg/context';
import type { Prim3Props } from '@/engine/renderers/svg/types';
import type { Scope } from '@/engine/ir/types';
import { px as round } from '@/engine/renderers/svg/coords';
import { arabicMath } from '@/engine/artex';
import { useMathNotation, useSceneText } from '@/engine/artex/context';
import { keepInFrame, textWidth } from '@/engine/renderers/svg/textFit';

export type Anchor = 'start' | 'middle' | 'end';

const ALIGN = { start: 'left', middle: 'center', end: 'right' } as const;

export function Tex3({
  x,
  y,
  anchor = 'middle',
  size,
  color,
  tex,
  room,
}: {
  x: number;
  y: number;
  anchor?: Anchor;
  size: number;
  color: string;
  tex: string;
  room: number;
}) {
  const arabic = useMathNotation() === 'ar';
  const html = arabic
    ? arabicMath(tex, false).html
    : themeTex(katex.renderToString(texColors(tex), { throwOnError: false }));
  return (
    <foreignObject
      x={anchor === 'start' ? x : anchor === 'end' ? x - 2 * room : x - room}
      y={y - size}
      width={2 * room}
      height={size * 3}
      overflow="visible"
      pointerEvents="none"
    >
      <div
        dir={arabic ? 'rtl' : 'ltr'}
        style={{
          fontSize: size,
          fontWeight: 600,
          color,
          textAlign: ALIGN[anchor],
          whiteSpace: 'nowrap',
          lineHeight: 1.35,
        }}
      >
        <span
          style={{ display: 'inline-block', unicodeBidi: 'isolate' }}
          dangerouslySetInnerHTML={{ __html: html }}
        />
      </div>
    </foreignObject>
  );
}

export function placeOf(obj: any, scope: Scope, cx: Prim3Props['cx']): [number, number, Anchor] {
  if (obj.fixed) {
    const u = evalNumber(obj.x, scope);
    const v = evalNumber(obj.y, scope);
    return [round(u * cx.W), round(v * cx.H), u < 1 / 3 ? 'start' : u > 2 / 3 ? 'end' : 'middle'];
  }
  const x = evalNumber(obj.x, scope);
  const y = evalNumber(obj.y, scope);
  const z = evalNumber(obj.z, scope);
  if (![x, y, z].every(Number.isFinite)) return [NaN, NaN, 'middle'];
  const [px, py] = cx.project3(x, y, z);
  return [px, py, 'middle'];
}

export default function Label3({ obj, scope, cx }: Prim3Props) {
  const sceneText = useSceneText();
  const [at, py, anchor] = placeOf(obj, scope, cx);
  if (![at, py].every(Number.isFinite)) return null;
  const size = obj.fontSize ?? (obj.tex ? 16 : 13);
  const shown = interpolate(obj.text, scope);
  const px =
    obj.fixed || anchor !== 'middle'
      ? at
      : keepInFrame(
          at,
          textWidth(obj.tex ? shown.replace(/\\[a-zA-Z]+|[${}]/g, '') : sceneText(shown), size),
          cx.W
        );

  if (obj.tex)
    return (
      <Tex3
        x={px}
        y={py}
        anchor={anchor}
        size={obj.fontSize ?? 16}
        color={ink(obj, resolveColor(obj.color))}
        tex={interpolate(obj.text, scope)}
        room={cx.W}
      />
    );

  return (
    <text
      x={px}
      y={py}
      direction="ltr"
      style={{ unicodeBidi: 'isolate' }}
      textAnchor={anchor}
      fontSize={obj.fontSize ?? 13}
      fontWeight={600}
      fill={ink(obj, resolveColor(obj.color))}
      stroke={LABEL_HALO}
      strokeWidth={3}
      paintOrder="stroke"
    >
      {sceneText(interpolate(obj.text, scope))}
    </text>
  );
}
