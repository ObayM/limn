import { interpolate } from '@/engine/runtime/eval';
import type { Scope } from '@/engine/ir/types';
import { useFigureTex, useMathNotation, useSceneText } from '@/engine/artex/context';
import {
  HtmlLabel,
  INLINE_MATH,
  mixedHtml,
  useMathHtml,
} from '@/engine/renderers/svg/primitives/Label';
import { CARD } from './skin';

const BESIDE_TEXT = 1.06;
const HALO = 4;
const ARABIC = /[\u0600-\u06ff]/;

export type Anchor = 'start' | 'middle' | 'end';

export const withMinus = (text: string) => text.replace(/(^|[\s([,=])-(?=[\d.])/g, '$1−');

export default function Name({
  x,
  y,
  text,
  scope,
  color,
  anchor = 'start',
  size = 16,
  weight = 500,
  tex = false,
  halo = true,
  wrap,
}: {
  x: number;
  y: number;
  text: Parameters<typeof interpolate>[0];
  scope: Scope;
  color: string;
  anchor?: Anchor;
  size?: number;
  weight?: number;
  tex?: boolean;
  halo?: boolean;
  wrap?: (shown: string) => string[];
}) {
  const sceneText = useSceneText();
  const figureTex = useFigureTex();
  const arabic = useMathNotation() === 'ar';
  const math = useMathHtml();
  const raw = interpolate(text, scope);
  const formula = tex ? raw : figureTex(raw);
  const box = { x, y, color, anchor, span: 1200 };
  if (formula !== null)
    return (
      <HtmlLabel
        {...box}
        html={math(formula)}
        fontSize={tex ? size : size * BESIDE_TEXT}
        rtl={arabic}
      />
    );
  if (INLINE_MATH.test(raw))
    return (
      <HtmlLabel
        {...box}
        html={mixedHtml(raw, math)}
        fontSize={size}
        weight={weight}
        rtl={ARABIC.test(raw.replace(/\$[^$]+\$/g, ''))}
      />
    );
  const shown = sceneText(withMinus(raw));
  const lines = wrap ? wrap(shown) : [shown];
  return (
    <text
      data-label
      x={x}
      y={y}
      direction="ltr"
      style={{ unicodeBidi: 'isolate' }}
      textAnchor={anchor}
      fontSize={size}
      fontWeight={weight}
      fill={color}
      stroke={halo ? CARD : undefined}
      strokeWidth={halo ? HALO : undefined}
      strokeLinejoin="round"
      paintOrder="stroke"
    >
      {lines.length === 1
        ? shown
        : lines.map((line, i) => (
            <tspan key={i} x={x} dy={i ? '1.21em' : 0}>
              {line}
            </tspan>
          ))}
    </text>
  );
}
