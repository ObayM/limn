import type { ComponentType } from 'react';
import type { Prim3Props, PrimProps } from '@/engine/renderers/svg/types';
import { svgPrimitives } from '@/engine/renderers/svg/registry';
import { space3Primitives } from '@/engine/renderers/svg/registry3';
import Line from '@/engine/renderers/svg/primitives/Line';
import Curve from '@/engine/renderers/svg/primitives/Curve';
import Arc from '@/engine/renderers/svg/primitives/Arc';
import Angle from '@/engine/renderers/svg/primitives/Angle';
import Brace from '@/engine/renderers/svg/primitives/Brace';
import Dimension from '@/engine/renderers/svg/primitives/Dimension';
import Slope from '@/engine/renderers/svg/primitives/Slope';
import Callout from '@/engine/renderers/svg/primitives/Callout';
import Area from '@/engine/renderers/svg/primitives/Area';
import Arc3 from '@/engine/renderers/svg/primitives3/Arc3';
import { FlatPoint, FlatPoint3 } from './Dot';
import { FlatAtom, FlatHighlight, FlatLabel, FlatTube } from './labels';
import { FlatLabel3, FlatPlane3, FlatSegment3 } from './labels3';
import { FlatPolygon3, FlatVector, Shape } from './shapes';
import { FlatPart } from './circuit';
import { LINE, isDotted } from './skin';

type Styled = { obj: { style?: string } };

function thick<P extends Styled>(Drawn: ComponentType<P>, usual?: string) {
  return function Thick(props: P) {
    const style = isDotted(props.obj.style ?? usual) ? 'dots' : undefined;
    return <Drawn {...props} obj={{ ...props.obj, strokeWidth: LINE, style }} />;
  };
}

const FlatArea = (props: PrimProps) => <Area {...props} obj={{ opacity: 0.24, ...props.obj }} />;

export const flatPrimitives: Record<string, ComponentType<PrimProps>> = {
  ...svgPrimitives,
  line: thick(Line),
  curve: thick(Curve),
  arc: thick(Arc),
  angle: thick(Angle),
  brace: thick(Brace),
  dimension: thick(Dimension),
  slope: thick(Slope, 'dotted'),
  callout: thick(Callout),
  area: FlatArea,
  rect: Shape,
  circle: Shape,
  polygon: Shape,
  vector: FlatVector,
  point: FlatPoint,
  label: FlatLabel,
  atom: FlatAtom,
  highlight: FlatHighlight,
  tube: FlatTube,
  part: FlatPart,
};

export const flatPrimitives3: Record<string, ComponentType<Prim3Props>> = {
  ...space3Primitives,
  point3: FlatPoint3,
  segment3: FlatSegment3,
  polygon3: FlatPolygon3,
  plane3: FlatPlane3,
  label3: FlatLabel3,
  arc3: thick(Arc3),
};
