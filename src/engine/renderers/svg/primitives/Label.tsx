import katex from 'katex';
import { evalNumber, interpolate } from '@/engine/runtime/eval';
import { resolveColor, texColors, themeTex } from '@/engine/colors';
import type { PrimProps } from '@/engine/renderers/svg/types';
import { arabicMath } from '@/engine/artex';
import { useMathNotation, useSceneText } from '@/engine/artex/context';

const ALIGN = { start: 'left', middle: 'center', end: 'right' } as const;

export default function Label({ obj, scope, cx }: PrimProps) {
  const arabic = useMathNotation() === 'ar';
  const sceneText = useSceneText();
  const px = cx.toX(evalNumber(obj.x, scope));
  const py = cx.toY(evalNumber(obj.y, scope));
  if (!Number.isFinite(px) || !Number.isFinite(py)) return null;
  const anchor: keyof typeof ALIGN = obj.anchor ?? 'start';
  const color = resolveColor(obj.color ?? 'neutral');

  if (obj.tex) {
    const fontSize = obj.fontSize ?? 18;
    const raw = interpolate(obj.text, scope);
    const html = arabic
      ? arabicMath(raw, false).html
      : themeTex(katex.renderToString(texColors(raw), { throwOnError: false }));

    const span = 2 * cx.W;
    return (
      <foreignObject
        data-label
        x={anchor === 'middle' ? px - span / 2 : anchor === 'end' ? px - span : px}
        y={py - fontSize}
        width={span}
        height={fontSize * 3}
        overflow="visible"
        pointerEvents="none"
      >
        <div
          dir={arabic ? 'rtl' : 'ltr'}
          style={{
            fontSize,
            color,
            textAlign: ALIGN[anchor],
            whiteSpace: 'nowrap',
            lineHeight: 1.35,
          }}
        >
          <span
            data-label-box
            style={{ display: 'inline-block', unicodeBidi: 'isolate' }}
            dangerouslySetInnerHTML={{ __html: html }}
          />
        </div>
      </foreignObject>
    );
  }

  return (
    // the scene is an ltr island whatever the page direction, so `start` keeps
    // meaning the left edge and a label never reflows into its own diagram
    <text
      data-label
      x={px}
      y={py}
      direction="ltr"
      style={{ unicodeBidi: 'isolate' }}
      textAnchor={anchor}
      fontSize={obj.fontSize ?? 14}
      fontWeight={600}
      fill={color}
    >
      {sceneText(interpolate(obj.text, scope))}
    </text>
  );
}
