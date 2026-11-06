import type { ConstructSpec, PropSpec } from './types';
import { FLAT } from './types';

export const NOTE_COMMON: readonly PropSpec[] = [
  { name: 'color', type: 'color' },
  { name: 'show', type: 'expr', ir: 'visibleIf' },
  { name: 'width', type: 'num', ir: 'strokeWidth' },
  { name: 'alpha', type: 'expr' },
];

export const ANNOTATIONS: readonly ConstructSpec[] = [
  {
    keyword: 'brace',
    family: 'annotation',
    spaces: [...FLAT, 'numberline'],
    ir: 'brace',
    syntax: 'brace <id> = (x1,y1) -> (x2,y2) { [label: "<text>"], [flip] }',
    doc: 'A curly brace spanning two points, with its label at the tip. Use it to name an interval or a group. `flip` puts it on the other side.',
    props: [
      { name: 'label', type: 'text', doc: 'text at the tip, `${expr}` is live' },
      { name: 'flip', type: 'flag', doc: 'draw on the other side of the segment' },
    ],
    common: NOTE_COMMON,
    example:
      'param w = 3 { range: [1, 5] }\nline base = (0, 0) -> (w, 0)\nbrace span = (0, 0) -> (w, 0) { label: "${w} s", flip }\nslider w',
  },
  {
    keyword: 'dimension',
    family: 'annotation',
    spaces: FLAT,
    ir: 'dimension',
    syntax:
      'dimension <id> = (x1,y1) -> (x2,y2) { [label: "<text>"], [offset: <pixels>], [style: dashed] }',
    doc: 'A measuring line beside a segment, with a cap at each end and its label outside. `offset:` is how far it stands off in pixels (14 by default); a negative offset moves it to the other side.',
    props: [
      { name: 'label', type: 'text', doc: 'text beside the line, `${expr}` is live' },
      { name: 'offset', type: 'num', doc: 'pixels away from the segment' },
      { name: 'style', type: { enum: ['solid', 'dashed', 'dotted'] } },
    ],
    common: NOTE_COMMON,
    example:
      'rect box = (0, 0) { w: 4, h: 2 }\ndimension wide = (0, 2) -> (4, 2) { label: "4 m" }\ndimension tall = (4, 2) -> (4, 0) { label: "2 m" }',
  },
  {
    keyword: 'slope',
    family: 'annotation',
    spaces: FLAT,
    ir: 'slope',
    syntax:
      'slope <id> = (x1,y1) -> (x2,y2) { [run: "<text>"], [rise: "<text>"], [over], [style: solid] }',
    doc: 'A slope triangle between two points of a line or a curve: a horizontal run and a vertical rise, each with its own label outside the triangle. The corner sits under the second point; `over` puts it over the first one instead. Dashed unless `style:` says otherwise.',
    props: [
      { name: 'run', type: 'text', doc: 'label on the horizontal leg' },
      { name: 'rise', type: 'text', doc: 'label on the vertical leg' },
      { name: 'over', type: 'flag', doc: 'corner at (x1, y2) instead of (x2, y1)' },
      { name: 'style', type: { enum: ['solid', 'dashed', 'dotted'] } },
    ],
    common: NOTE_COMMON,
    example:
      'curve q = 2*x { color: charge }\nslope tri = (0.5, 1) -> (2.5, 5) { run: "Δt = 2 s", rise: "ΔQ = 4 C" }',
  },
  {
    keyword: 'callout',
    family: 'annotation',
    spaces: FLAT,
    ir: 'callout',
    syntax: 'callout [id] at (x, y) = "<text>" { to: (tx, ty), [size: <n>] }',
    doc: 'A note at (x, y) with a leader line to the thing it is about, ending in a dot at `to:`. The text turns away from the target by itself, so the line never runs through it.',
    props: [
      { name: 'to', type: 'pair', required: true, ir: 'tx', doc: 'the point the leader ends on' },
      { name: 'size', type: 'num', ir: 'fontSize', doc: 'font size in pixels (14 by default)' },
    ],
    common: NOTE_COMMON,
    example: 'curve f = 4 - (x - 2)^2\ncallout at (3.6, 4.6) = "the highest point" { to: (2, 4) }',
  },
  {
    keyword: 'angle',
    family: 'annotation',
    spaces: FLAT,
    ir: 'angle',
    syntax:
      'angle <id> = [(ax,ay), (vx,vy), (bx,by)] { [label: "<text>"], [r: <pixels>], [right] }',
    doc: 'The angle at the middle point between the rays to the other two, drawn as an arc on the screen, so it matches what the eye sees even when the two axes have different scales. It always marks the smaller angle. `right` draws the square corner of a right angle.',
    props: [
      { name: 'label', type: 'text', doc: 'text just outside the arc' },
      { name: 'r', type: 'num', doc: 'arc radius in pixels (24 by default)' },
      { name: 'right', type: 'flag', doc: 'a square corner instead of an arc' },
    ],
    common: NOTE_COMMON,
    example:
      'line ground = (0, 0) -> (5, 0)\nline ramp = (0, 0) -> (4, 3)\nangle tilt = [(5, 0), (0, 0), (4, 3)] { label: "θ" }',
  },
  {
    keyword: 'highlight',
    family: 'annotation',
    spaces: FLAT,
    ir: 'highlight',
    syntax: 'highlight <id> = (x1,y1) -> (x2,y2) { [pad: <pixels>], [opacity: <n>] }',
    doc: 'A flat tinted box between two corners, to pull the eye to a region. Write it before the objects it sits behind. `pad:` grows it by that many pixels on every side.',
    props: [
      { name: 'pad', type: 'num', doc: 'extra pixels on every side' },
      { name: 'opacity', type: 'num', doc: 'fill opacity (0.16 by default)' },
    ],
    common: NOTE_COMMON,
    example: 'highlight zone = (1, 0) -> (2, 4) { color: warning }\ncurve f = x^2',
  },
];
