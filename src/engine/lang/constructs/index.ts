import type { Stmt } from '../ast';
import type { CompileScope } from '../emit/helpers';
import type { EmitCtx } from '../emit/ctx';
import type { ParserCtx } from '../parse/ctx';
import { parseParam } from './state/param';
import { parseBoolDecl } from './state/bool';
import { parseChoice } from './state/choice';
import { parseLet } from './logic/let';
import { parseDef } from './logic/def';
import { parseFor } from './logic/for';
import { parseRepeat } from './logic/repeat';
import { parseIf } from './logic/if';
import { parseReveal } from './logic/reveal';
import { parseGroup } from './logic/group';
import { parseCurve } from './objects/curve';
import { parsePlot, emitPlot } from './objects/plot';
import { parseBand, emitBand } from './objects/band';
import { parseBars, emitBars } from './objects/bars';
import { parseArea } from './objects/area';
import { parsePoint } from './objects/point';
import { parseLine } from './objects/line';
import { parseLabel } from './objects/label';
import { parseRect } from './objects/rect';
import { parseCircle } from './objects/circle';
import { parsePolygon } from './objects/polygon';
import { parseVector } from './objects/vector';
import { parseArc } from './objects/arc';
import { parseSpan } from './annotations/span';
import { parsePointer } from './annotations/callout';
import { parseAngle } from './annotations/angle';
import { parseImage } from './objects/image';
import { parseMolecule } from './chem/molecule';
import { parseReaction } from './chem/reaction';
import { parseOrbitals } from './chem/orbitals';
import { parsePtable } from './chem/ptable';
import { parseTube } from './chem/tube';
import { parseGas } from './video/gas';
import { parseCut } from './video/cut';
import { parsePoint3 } from './objects3/point3';
import { parseSegment3 } from './objects3/segment3';
import { parsePolygon3 } from './objects3/polygon3';
import { parsePlane3 } from './objects3/plane3';
import { parseLabel3 } from './objects3/label3';
import { parseArc3 } from './objects3/arc3';
import { parsePart } from './circuit/part';
import { parseSource } from './magnet/source';
import { parseSlider } from './controls/slider';
import { parseToggle } from './controls/toggle';
import { parseStepper } from './controls/stepper';
import { parsePicker } from './controls/picker';
import { parseButton } from './controls/button';
import { parseStep } from './timeline/step';
import { parseMorph } from './logic/morph';
import { emitLet } from './logic/let';
import { emitDef } from './logic/def';
import { emitFor } from './logic/for';
import { emitRepeat } from './logic/repeat';
import { emitIf } from './logic/if';
import { emitReveal } from './logic/reveal';
import { emitGroup } from './logic/group';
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
import { emitMolecule } from './chem/molecule';
import { emitReaction } from './chem/reaction';
import { emitOrbitals } from './chem/orbitals';
import { emitPtable } from './chem/ptable';
import { emitTube } from './chem/tube';
import { emitGas } from './video/gas';
import { emitCut } from './video/cut';
import { emitPartStmt } from './circuit/part';
import { emitSource } from './magnet/source';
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
  group: emitGroup,
  call_s: emitCall,
  scene: emitSpace,
  param: emitParam,
  bool_d: emitBool,
  choice_d: emitChoice,
  curve: emitCurve,
  plot: emitPlot,
  band: emitBand,
  bars: emitBars,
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
  molecule: emitMolecule,
  reaction: emitReaction,
  orbitals: emitOrbitals,
  ptable: emitPtable,
  tube: emitTube,
  gas: emitGas,
  cut: emitCut,
  part: emitPartStmt,
  source: emitSource,
  slider: emitSlider,
  toggle: emitToggle,
  stepper: emitStepper,
  picker: emitPicker,
  button: emitButton,
  morph: emitMorph,
  step: emitStep,
};

export const PARSERS = new Map<string, (p: ParserCtx, ln: number) => Stmt>([
  ['param', parseParam],
  ['bool', parseBoolDecl],
  ['choice', parseChoice],
  ['let', parseLet],
  ['def', parseDef],
  ['for', parseFor],
  ['repeat', parseRepeat],
  ['if', parseIf],
  ['reveal', parseReveal],
  ['group', parseGroup],
  ['curve', parseCurve],
  ['plot', parsePlot],
  ['band', parseBand],
  ['bars', parseBars],
  ['area', parseArea],
  ['point', parsePoint],
  ['line', parseLine],
  ['label', parseLabel],
  ['rect', parseRect],
  ['circle', parseCircle],
  ['polygon', parsePolygon],
  ['vector', parseVector],
  ['arc', parseArc],
  ['brace', parseSpan],
  ['dimension', parseSpan],
  ['slope', parseSpan],
  ['highlight', parseSpan],
  ['callout', parsePointer],
  ['angle', parseAngle],
  ['image', parseImage],
  ['molecule', parseMolecule],
  ['reaction', parseReaction],
  ['orbitals', parseOrbitals],
  ['ptable', parsePtable],
  ['tube', parseTube],
  ['gas', parseGas],
  ['cut', parseCut],
  ['point3', parsePoint3],
  ['segment3', parseSegment3],
  ['polygon3', parsePolygon3],
  ['plane3', parsePlane3],
  ['label3', parseLabel3],
  ['arc3', parseArc3],
  ['battery', parsePart],
  ['resistor', parsePart],
  ['lamp', parsePart],
  ['rheostat', parsePart],
  ['switch', parsePart],
  ['switch2', parsePart],
  ['wire', parsePart],
  ['ammeter', parsePart],
  ['voltmeter', parsePart],
  ['node', parsePart],
  ['field', parseSource],
  ['magnet', parseSource],
  ['probe', parseSource],
  ['slider', parseSlider],
  ['toggle', parseToggle],
  ['stepper', parseStepper],
  ['picker', parsePicker],
  ['button', parseButton],
  ['step', parseStep],
  ['morph', parseMorph],
]);
