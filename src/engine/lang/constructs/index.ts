import type { Stmt } from '../ast';
import type { CompileScope } from '../emit/helpers';
import type { EmitCtx } from '../emit/ctx';
import { emitLet } from './logic/let';
import { emitDef } from './logic/def';
import { emitFor } from './logic/for';
import { emitRepeat } from './logic/repeat';
import { emitIf } from './logic/if';
import { emitReveal } from './logic/reveal';
import { emitCall } from './logic/call';
import { emitSpace } from './body/scene';
import { emitParam } from './state/param';
import { emitBool } from './state/bool';
import { emitChoice } from './state/choice';
import { emitCurve } from './objects/curve';
import { emitArea } from './objects/area';
import { emitPoint } from './objects/point';
import { emitLine } from './objects/line';
import { emitLabel } from './objects/label';
import { emitRect } from './objects/rect';
import { emitCircle } from './objects/circle';
import { emitPolygon } from './objects/polygon';
import { emitPoint3 } from './objects3/point3';
import { emitSegment3 } from './objects3/segment3';
import { emitPolygon3 } from './objects3/polygon3';
import { emitPlane3 } from './objects3/plane3';
import { emitLabel3 } from './objects3/label3';
import { emitArc3 } from './objects3/arc3';
import { emitVector } from './objects/vector';
import { emitArc } from './objects/arc';
import { emitSpan } from './annotations/span';
import { emitCallout } from './annotations/callout';
import { emitAngle } from './annotations/angle';
import { emitImage } from './objects/image';
import { emitGas } from './video/gas';
import { emitCut } from './video/cut';
import { emitPartStmt } from './circuit/part';
import { emitSlider } from './controls/slider';
import { emitToggle } from './controls/toggle';
import { emitStepper } from './controls/stepper';
import { emitPicker } from './controls/picker';
import { emitButton } from './controls/button';
import { emitMorph } from './logic/morph';
import { emitStep } from './timeline/step';

export type Emitter<K extends Stmt['k']> = (
  s: Extract<Stmt, { k: K }>,
  cScope: CompileScope,
  ctx: EmitCtx
) => void;

export const EMITTERS: { [K in Stmt['k']]?: Emitter<K> } = {
  let: emitLet,
  def: emitDef,
  for_s: emitFor,
  repeat_s: emitRepeat,
  if_s: emitIf,
  reveal: emitReveal,
  call_s: emitCall,
  scene: emitSpace,
  param: emitParam,
  bool_d: emitBool,
  choice_d: emitChoice,
  curve: emitCurve,
  area: emitArea,
  point: emitPoint,
  line: emitLine,
  label: emitLabel,
  rect: emitRect,
  circle: emitCircle,
  polygon: emitPolygon,
  point3: emitPoint3,
  segment3: emitSegment3,
  polygon3: emitPolygon3,
  plane3: emitPlane3,
  label3: emitLabel3,
  arc3: emitArc3,
  vector: emitVector,
  arc: emitArc,
  span: emitSpan,
  pointer: emitCallout,
  angle: emitAngle,
  image: emitImage,
  gas: emitGas,
  cut: emitCut,
  part: emitPartStmt,
  slider: emitSlider,
  toggle: emitToggle,
  stepper: emitStepper,
  picker: emitPicker,
  button: emitButton,
  morph: emitMorph,
  step: emitStep,
};
