'use client';
import {
  resolveColor,
  AXIS_LABEL,
  AXIS_LABEL_WEIGHT,
  LABEL_HALO,
  SCENE_FONT,
} from '@/engine/colors';
import { useSceneText } from '@/engine/artex/context';
import type { SceneIR } from '@/engine/ir/types';

type Title = NonNullable<SceneIR['space']['xAxis']>;

export default function AxisTitle({
  title,
  x,
  y,
  anchor,
  baseline,
}: {
  title: Title;
  x: number;
  y: number;
  anchor: 'start' | 'middle' | 'end';
  baseline?: 'hanging' | 'auto';
}) {
  const sceneText = useSceneText();
  const name = title.name && sceneText(title.name);
  return (
    <text
      x={x}
      y={y}
      textAnchor={anchor}
      dominantBaseline={baseline}
      fontSize={15}
      fontWeight={AXIS_LABEL_WEIGHT}
      fill={AXIS_LABEL}
      stroke={LABEL_HALO}
      strokeWidth={3}
      paintOrder="stroke"
      style={{ fontFamily: SCENE_FONT }}
    >
      {name && (
        <tspan
          fill={title.color ? resolveColor(title.color) : undefined}
          fontStyle={/^[A-Za-z]\S{0,2}$/.test(name) ? 'italic' : undefined}
        >
          {name}
        </tspan>
      )}
      {title.unit && `${name ? ' ' : ''}(${sceneText(title.unit)})`}
    </text>
  );
}
