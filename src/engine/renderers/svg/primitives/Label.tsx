import katex from 'katex';
import { evalNumber, interpolate } from '@/engine/runtime/eval';
import { resolveColor, texColors, themeTex } from '@/engine/colors';
import { ink } from '@/engine/renderers/svg/context';
import { px as round } from '@/engine/renderers/svg/coords';
import type { PrimProps } from '@/engine/renderers/svg/types';
import type { Scope } from '@/engine/ir/types';
import { arabicMath } from '@/engine/artex';
import { useMathNotation, useSceneText } from '@/engine/artex/context';
import { EDGE, wrapWords } from '@/engine/renderers/svg/textFit';

const GLYPH = 0.62;
const FIT_GAP = 4;
const FIT_MIN = 8;

const ALIGN = { start: 'left', middle: 'center', end: 'right' } as const;

export function TexLabel({
  x,
  y,
  text,
  scope,
  color,
  span,
  anchor = 'start',
  fontSize = 18,
}: {
  x: number;
  y: number;
  text: Parameters<typeof interpolate>[0];
  scope: Scope;
  color: string;
  span: number;
  anchor?: keyof typeof ALIGN;
  fontSize?: number;
}) {
  const arabic = useMathNotation() === 'ar';
  const raw = interpolate(text, scope);
  const html = arabic
    ? arabicMath(raw, false).html
    : themeTex(katex.renderToString(texColors(raw), { throwOnError: false }));

  return (
    <foreignObject
      data-label
      x={anchor === 'middle' ? x - span / 2 : anchor === 'end' ? x - span : x}
      y={y - fontSize}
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

export default function Label({ obj, scope, cx }: PrimProps) {
  const sceneText = useSceneText();
  const px = cx.toX(evalNumber(obj.x, scope));
  const py = cx.toY(evalNumber(obj.y, scope));
  if (!Number.isFinite(px) || !Number.isFinite(py)) return null;
  const anchor: keyof typeof ALIGN = obj.anchor ?? 'start';
  const color = ink(obj, resolveColor(obj.color ?? 'neutral'));
  const fontSize = obj.fit
    ? round(
        Math.max(
          FIT_MIN,
          Math.min(
            obj.fontSize ?? 14,
            (Math.abs(cx.toX(obj.fit.w) - cx.toX(0)) - FIT_GAP) / (obj.fit.chars * GLYPH)
          )
        )
      )
    : (obj.fontSize ?? 14);

  if (obj.tex)
    return (
      <TexLabel
        x={px}
        y={py}
        text={obj.text}
        scope={scope}
        color={color}
        span={2 * cx.W}
        anchor={anchor}
        fontSize={obj.fontSize ?? 18}
      />
    );

  const shown = sceneText(interpolate(obj.text, scope));
  const lines = wrapWords(shown, fontSize, cx.W - 2 * EDGE);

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
      fontSize={fontSize}
      fontWeight={600}
      fill={color}
    >
      {lines.length === 1
        ? shown
        : lines.map((line, i) => (
            <tspan key={i} x={px} dy={i ? '1.25em' : 0}>
              {line}
            </tspan>
          ))}
    </text>
  );
}
