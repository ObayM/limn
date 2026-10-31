import type { ComponentType } from 'react';
import type { PrimProps } from './types';
import Curve from './primitives/Curve';
import Area from './primitives/Area';
import Point from './primitives/Point';
import Line from './primitives/Line';
import Label from './primitives/Label';
import Rect from './primitives/Rect';
import Circle from './primitives/Circle';
import Polygon from './primitives/Polygon';
import Vector from './primitives/Vector';
import Arc from './primitives/Arc';
import Image from './primitives/Image';
import Gas from './primitives/Gas';
import Brace from './primitives/Brace';
import Dimension from './primitives/Dimension';
import Slope from './primitives/Slope';
import Highlight from './primitives/Highlight';
import Callout from './primitives/Callout';
import Angle from './primitives/Angle';
import Atom from './primitives/Atom';
import Part from './circuit/Part';

// type -> renderer. adding a primitive is just dropping one in here (like blockRegistry)
export const svgPrimitives: Record<string, ComponentType<PrimProps>> = {
  curve: Curve,
  area: Area,
  point: Point,
  line: Line,
  label: Label,
  rect: Rect,
  circle: Circle,
  polygon: Polygon,
  vector: Vector,
  arc: Arc,
  brace: Brace,
  dimension: Dimension,
  slope: Slope,
  highlight: Highlight,
  callout: Callout,
  angle: Angle,
  image: Image,
  atom: Atom,
  gas: Gas,
  part: Part,
};
