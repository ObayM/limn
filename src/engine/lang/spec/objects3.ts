import type { ConstructSpec } from './types';
import { OBJECT_COMMON, commonIn } from './objects';
import { NOTE_COMMON } from './annotations';

export const OBJECTS3: readonly ConstructSpec[] = [
  {
    keyword: 'point3',
    family: 'object3',
    spaces: ['space3'],
    ir: 'point3',
    syntax:
      'point3 <id> = (x, y, z) { [drag: x -> a | xy -> (a, b)], [snap: <n>|(n1,n2)|grid], [props] }',
    doc: 'A point in space. `guides` drops the dashed rails down to the xy plane and along to each axis, which is what makes an isolated dot readable — without them a projected point is genuinely ambiguous.\n\nA pointer cannot pick a depth, so a dragged point3 moves along one world axis (`drag: z -> c`) or across one axis plane through it (`drag: xy -> (a, b)`, also `xz` and `yz`), writing the params in order. Draw it at exactly those params; `snap` rounds them as on a plane point.',
    props: [
      { name: 'label', type: 'text', doc: 'text beside the point, `${}` interpolates' },
      {
        name: 'labelOffset',
        type: 'pair',
        doc: 'nudge the label by (dx, dy) screen pixels after projection, y down',
      },
      { name: 'guides', type: 'flag', doc: 'dashed rails to the coordinate planes' },
      {
        name: 'drag',
        type: 'expr',
        ir: 'draggable',
        shows: 'axes -> param(s)',
        doc: 'drag along an axis or across a plane',
      },
      { name: 'snap', type: 'num', ir: 'draggable', doc: 'round the dragged params to a step' },
      { name: 'r', type: 'num', doc: 'radius in pixels' },
      { name: 'open', type: 'flag', doc: 'hollow marker' },
    ],
    common: commonIn('space3', 'ghost'),
    example:
      'scene space3 {\n  x: [-4, 4]\n  y: [-4, 4]\n  z: [-4, 4]\n  param az = 55 { range: [0, 360], step: 5 }\n  camera: [az, 26]\n  slider az { label: "spin" }\n  grid\n  param a = 3 { range: [-4, 4] }\n  param b = 2 { range: [-4, 4] }\n  point3 P = (a, b, 2) { label: "P(${a}, ${b}, 2)", guides, color: accent, drag: xy -> (a, b), snap: 1 }\n}',
  },
  {
    keyword: 'segment3',
    family: 'object3',
    spaces: ['space3'],
    ir: 'segment3',
    syntax: 'segment3 <id> = (x1, y1, z1) -> (x2, y2, z2) { [arrow] [props] }',
    doc: 'A straight piece of a line between two points in space. Add `arrow` to make it a vector.',
    props: [
      { name: 'arrow', type: 'flag', doc: 'draw an arrowhead at the far end' },
      { name: 'label', type: 'text', doc: 'text at the midpoint' },
    ],
    common: commonIn('space3', 'draw'),
    example:
      'scene space3 {\n  x: [-4, 4]\n  y: [-4, 4]\n  z: [-4, 4]\n  param az = 55 { range: [0, 360], step: 5 }\n  camera: [az, 26]\n  slider az { label: "spin" }\n  segment3 v = (0, 0, 0) -> (3, 2, 2) { arrow, color: accent, label: "v" }\n}',
  },
  {
    keyword: 'polygon3',
    family: 'object3',
    spaces: ['space3'],
    ir: 'polygon3',
    syntax: 'polygon3 <id> = [(x, y, z), (x, y, z), ...] { [props] }',
    doc: 'A flat face through three or more points. Faces are painted back to front by their average depth, so overlapping faces stack in a believable order.',
    props: [
      { name: 'fill', type: 'color', doc: 'fill color (defaults to the stroke color)' },
      { name: 'opacity', type: 'num', doc: 'fill opacity, default 0.22' },
    ],
    common: commonIn('space3', 'draw'),
    example:
      'scene space3 {\n  x: [-4, 4]\n  y: [-4, 4]\n  z: [-4, 4]\n  param az = 55 { range: [0, 360], step: 5 }\n  camera: [az, 26]\n  slider az { label: "spin" }\n  polygon3 base = [(0, 0, 0), (3, 0, 0), (3, 3, 0), (0, 3, 0)] { color: primary }\n  polygon3 side = [(0, 0, 0), (3, 0, 0), (0, 0, 3)] { color: accent }\n}',
  },
  {
    keyword: 'plane3',
    family: 'object3',
    spaces: ['space3'],
    ir: 'plane3',
    syntax: 'plane3 <id> { normal: (a, b, c), through: (x, y, z), [size: <n>] }',
    doc: 'A plane, drawn as a square patch of itself centred on `through` and perpendicular to `normal`. A plane is infinite, so `size:` only controls how much of it you draw. The normal cannot be the zero vector.',
    props: [
      {
        name: 'normal',
        type: 'triple',
        required: true,
        ir: 'nx',
        shows: '(a, b, c)',
        doc: 'the normal vector — required',
      },
      { name: 'through', type: 'triple', required: true, doc: 'a point on the plane — required' },
      { name: 'size', type: 'num', doc: 'half-width of the drawn patch, default 3' },
      { name: 'label', type: 'text', doc: 'text at the centre' },
      { name: 'fill', type: 'color' },
      { name: 'opacity', type: 'num' },
    ],
    common: OBJECT_COMMON,
    example:
      'scene space3 {\n  x: [-4, 4]\n  y: [-4, 4]\n  z: [-4, 4]\n  param az = 55 { range: [0, 360], step: 5 }\n  camera: [az, 26]\n  slider az { label: "spin" }\n  plane3 p { normal: (1, 1, 1), through: (0, 0, 0), size: 2.5, color: primary }\n  segment3 n = (0, 0, 0) -> (1, 1, 1) { arrow, color: accent }\n}',
  },
  {
    keyword: 'label3',
    family: 'object3',
    spaces: ['space3'],
    ir: 'label3',
    syntax:
      'label3 [<id>] at (x, y, z) = "text" { [props] }  |  label3 [<id>] at (u, v) = "text" { fixed }',
    doc: 'Free text anchored at a point in space, and `${}` interpolates live values. With `fixed` it is pinned to the frame and stays put while the figure spins, the place for a readout: `at (u, v)` is then fractions of the frame from its top-left corner, and the text grows away from the nearer side.',
    props: [
      { name: 'fontSize', type: 'num', doc: 'text size in pixels' },
      { name: 'tex', type: 'flag', doc: 'render as LaTeX' },
      { name: 'fixed', type: 'flag', doc: 'pin to the frame, at (u, v) from 0 to 1' },
    ],
    common: OBJECT_COMMON,
    example:
      'scene space3 {\n  x: [-4, 4]\n  y: [-4, 4]\n  z: [-4, 4]\n  param az = 55 { range: [0, 360], step: 5 }\n  camera: [az, 26]\n  slider az { label: "spin" }\n  point3 A = (2, 2, 2)\n  label3 at (2, 2, 2.7) = "A"\n  label3 at (0.04, 0.08) = "spin = ${az}°" { fixed }\n}',
  },
  {
    keyword: 'arc3',
    family: 'object3',
    spaces: ['space3'],
    ir: 'arc3',
    syntax:
      'arc3 <id> = [(ax, ay, az), (vx, vy, vz), (bx, by, bz)] { [r: <n>], [label: "<tex>"], [right] }',
    doc: 'The angle at the middle point between the rays to the other two, drawn as an arc in the plane they span, so it turns with the figure. `r:` is the radius in scene units (a third of the shorter arm by default), `label:` is TeX set beside the middle of the arc, and `right` draws a square corner.',
    props: [
      { name: 'r', type: 'expr', doc: 'radius in scene units' },
      { name: 'label', type: 'text', doc: 'TeX at the middle of the arc, `${}` live' },
      { name: 'right', type: 'flag', doc: 'a square corner instead of an arc' },
    ],
    common: NOTE_COMMON,
    example:
      'scene space3 {\n  x: [-4, 4]\n  y: [-4, 4]\n  z: [-4, 4]\n  param az = 55 { range: [0, 360], step: 5 }\n  camera: [az, 26]\n  slider az { label: "spin" }\n  segment3 v = (0, 0, 0) -> (2, 2, 2) { arrow, color: primary }\n  arc3 t = [(3, 0, 0), (0, 0, 0), (2, 2, 2)] { r: 1, label: "\\theta_x", color: accent }\n}',
  },
];
