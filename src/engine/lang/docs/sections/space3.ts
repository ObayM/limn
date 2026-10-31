import type { DocSection } from '../types';
import { OBJECTS3 } from '../../spec/objects3';
import { docEntry } from '../../spec';

const SCENE = `scene space3 {
  x: [-4, 4]
  y: [-4, 4]
  z: [-4, 4]
  param az = 55 { range: [0, 360], step: 5 }
  camera: [az, 26]
  slider az { label: "spin" }`;

export const space3Section: DocSection = {
  id: 'space3',
  tier: 'space3',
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
    ...OBJECTS3.map(docEntry),
  ],
};
