import type { DocSection } from '../types';

const SCENE = `scene space3 {
  x: [-4, 4]
  y: [-4, 4]
  z: [-4, 4]
  param az = 55 { range: [0, 360], step: 5 }
  camera: [az, 26]
  slider az { label: "spin" }`;

export const space3Section: DocSection = {
  id: 'space3',
  title: 'Three dimensions',
  description:
    'A `scene space3` draws in 3D. It needs a `z: [min, max]` alongside `x` and `y`, and it projects orthographically the way a textbook draws a solid — no perspective, so parallel edges stay parallel and lengths along an axis stay comparable. Axes, arrowheads and unit ticks are drawn for you, and `grid` numbers the ticks, as on a plane. Point the `camera:` at a `param` and the learner can spin the figure, which is the only reliable way to resolve what is in front of what. The 3D objects below are only legal inside a `space3` scene, and the 2D ones (`curve`, `rect`, `circle`, ...) are not.',
  entries: [
    {
      keyword: 'space3',
      syntax: 'scene space3 { x: [..] y: [..] z: [..] [camera: [azimuth, elevation]] }',
      description:
        '`camera:` takes two angles in degrees: azimuth spins around the vertical z axis, elevation lifts the eye above the xy plane. Both are expressions, so binding either to a `param` gives you a turntable. Defaults to `[55, 26]`.',
      props: [
        { name: 'z', type: '[min, max]', description: 'the third domain — required' },
        {
          name: 'camera',
          type: '[expr, expr]',
          description: 'azimuth and elevation in degrees; bind to state to let the learner spin it',
        },
        { name: 'axes', type: 'flag', description: 'set `axes: false` to hide the drawn axes' },
        { name: 'grid', type: 'flag', description: 'number the unit ticks on each axis' },
      ],
      example: `${SCENE}
  point3 A = (3, 2, 2) { label: "A", guides }
}`,
    },
    {
      keyword: 'point3',
      syntax:
        'point3 <id> = (x, y, z) { [drag: x -> a | xy -> (a, b)], [snap: <n>|(n1,n2)|grid], [props] }',
      description:
        'A point in space. `guides` drops the dashed rails down to the xy plane and along to each axis, which is what makes an isolated dot readable — without them a projected point is genuinely ambiguous.\n\nA pointer cannot pick a depth, so a dragged point3 moves along one world axis (`drag: z -> c`) or across one axis plane through it (`drag: xy -> (a, b)`, also `xz` and `yz`), writing the params in order. Draw it at exactly those params; `snap` rounds them as on a plane point.',
      props: [
        { name: 'label', type: 'string', description: 'text beside the point, `${}` interpolates' },
        { name: 'guides', type: 'flag', description: 'dashed rails to the coordinate planes' },
        {
          name: 'drag',
          type: 'axes -> param(s)',
          description: 'drag along an axis or across a plane',
        },
        { name: 'snap', type: 'number', description: 'round the dragged params to a step' },
        { name: 'r', type: 'number', description: 'radius in pixels' },
        { name: 'open', type: 'flag', description: 'hollow marker' },
      ],
      example: `${SCENE}
  grid
  param a = 3 { range: [-4, 4] }
  param b = 2 { range: [-4, 4] }
  point3 P = (a, b, 2) { label: "P(\${a}, \${b}, 2)", guides, color: accent, drag: xy -> (a, b), snap: 1 }
}`,
    },
    {
      keyword: 'segment3',
      syntax: 'segment3 <id> = (x1, y1, z1) -> (x2, y2, z2) { [arrow] [props] }',
      description:
        'A straight piece of a line between two points in space. Add `arrow` to make it a vector.',
      props: [
        { name: 'arrow', type: 'flag', description: 'draw an arrowhead at the far end' },
        { name: 'label', type: 'string', description: 'text at the midpoint' },
      ],
      example: `${SCENE}
  segment3 v = (0, 0, 0) -> (3, 2, 2) { arrow, color: accent, label: "v" }
}`,
    },
    {
      keyword: 'polygon3',
      syntax: 'polygon3 <id> = [(x, y, z), (x, y, z), ...] { [props] }',
      description:
        'A flat face through three or more points. Faces are painted back to front by their average depth, so overlapping faces stack in a believable order.',
      props: [
        { name: 'fill', type: 'color', description: 'fill color (defaults to the stroke color)' },
        { name: 'opacity', type: 'number', description: 'fill opacity, default 0.22' },
      ],
      example: `${SCENE}
  polygon3 base = [(0, 0, 0), (3, 0, 0), (3, 3, 0), (0, 3, 0)] { color: primary }
  polygon3 side = [(0, 0, 0), (3, 0, 0), (0, 0, 3)] { color: accent }
}`,
    },
    {
      keyword: 'plane3',
      syntax: 'plane3 <id> { normal: (a, b, c), through: (x, y, z), [size: <n>] }',
      description:
        'A plane, drawn as a square patch of itself centred on `through` and perpendicular to `normal`. A plane is infinite, so `size:` only controls how much of it you draw. The normal cannot be the zero vector.',
      props: [
        { name: 'normal', type: '(a, b, c)', description: 'the normal vector — required' },
        { name: 'through', type: '(x, y, z)', description: 'a point on the plane — required' },
        { name: 'size', type: 'number', description: 'half-width of the drawn patch, default 3' },
        { name: 'label', type: 'string', description: 'text at the centre' },
      ],
      example: `${SCENE}
  plane3 p { normal: (1, 1, 1), through: (0, 0, 0), size: 2.5, color: primary }
  segment3 n = (0, 0, 0) -> (1, 1, 1) { arrow, color: accent }
}`,
    },
    {
      keyword: 'label3',
      syntax:
        'label3 [<id>] at (x, y, z) = "text" { [props] }  |  label3 [<id>] at (u, v) = "text" { fixed }',
      description:
        'Free text anchored at a point in space, and `${}` interpolates live values. With `fixed` it is pinned to the frame and stays put while the figure spins, the place for a readout: `at (u, v)` is then fractions of the frame from its top-left corner, and the text grows away from the nearer side.',
      props: [
        { name: 'fontSize', type: 'number', description: 'text size in pixels' },
        { name: 'tex', type: 'flag', description: 'render as LaTeX' },
        { name: 'fixed', type: 'flag', description: 'pin to the frame, at (u, v) from 0 to 1' },
      ],
      example: `${SCENE}
  point3 A = (2, 2, 2)
  label3 at (2, 2, 2.7) = "A"
  label3 at (0.04, 0.08) = "spin = \${az}°" { fixed }
}`,
    },
    {
      keyword: 'arc3',
      syntax:
        'arc3 <id> = [(ax, ay, az), (vx, vy, vz), (bx, by, bz)] { [r: <n>], [label: "<tex>"], [right] }',
      description:
        'The angle at the middle point between the rays to the other two, drawn as an arc in the plane they span, so it turns with the figure. `r:` is the radius in scene units (a third of the shorter arm by default), `label:` is TeX set beside the middle of the arc, and `right` draws a square corner.',
      props: [
        { name: 'r', type: 'expr', description: 'radius in scene units' },
        { name: 'label', type: 'string', description: 'TeX at the middle of the arc, `${}` live' },
        { name: 'right', type: 'flag', description: 'a square corner instead of an arc' },
      ],
      example: `${SCENE}
  segment3 v = (0, 0, 0) -> (2, 2, 2) { arrow, color: primary }
  arc3 t = [(3, 0, 0), (0, 0, 0), (2, 2, 2)] { r: 1, label: "\\theta_x", color: accent }
}`,
    },
  ],
};
