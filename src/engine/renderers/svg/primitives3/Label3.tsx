import katex from 'katex';
import { evalNumber, interpolate } from '@/engine/runtime/eval';
import { resolveColor, LABEL_HALO, texColors, themeTex } from '@/engine/colors';
import type { Prim3Props } from '@/engine/renderers/svg/types';
import { arabicMath } from '@/engine/artex';
import { useMathNotation, useSceneText } from '@/engine/artex/context';

export default function Label3({ obj, scope, cx }: Prim3Props) {
  const arabic = useMathNotation() === 'ar';
  const sceneText = useSceneText();
  const x = evalNumber(obj.x, scope);
  const y = evalNumber(obj.y, scope);
  const z = evalNumber(obj.z, scope);
  if (![x, y, z].every(Number.isFinite)) return null;
  const [px, py] = cx.project3(x, y, z);
  if (![px, py].every(Number.isFinite)) return null;

  if (obj.tex) {
    const fontSize = obj.fontSize ?? 16;
    const raw = interpolate(obj.text, scope);
    const html = arabic
      ? arabicMath(raw, false).html
      : themeTex(katex.renderToString(texColors(raw), { throwOnError: false }));
    return (
      <foreignObject
        x={px - cx.W}
        y={py - fontSize}
        width={2 * cx.W}
        height={fontSize * 3}
        overflow="visible"
        pointerEvents="none"
      >
        <div
          dir={arabic ? 'rtl' : 'ltr'}
          style={{
            fontSize,
            fontWeight: 600,
            color: resolveColor(obj.color),
            textAlign: 'center',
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

  return (
    <text
      x={px}
      y={py}
      direction="ltr"
      style={{ unicodeBidi: 'isolate' }}
      textAnchor="middle"
      fontSize={obj.fontSize ?? 13}
      fontWeight={600}
      fill={resolveColor(obj.color)}
      stroke={LABEL_HALO}
      strokeWidth={3}
      paintOrder="stroke"
    >
      {sceneText(interpolate(obj.text, scope))}
    </text>
  );
}
