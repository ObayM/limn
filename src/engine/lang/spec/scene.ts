import type { ConstructSpec } from './types';

export const SCENE: readonly ConstructSpec[] = [
  {
    keyword: 'scene',
    family: 'body',
    syntax:
      'scene <type> {\n  x: [min,max]\n  [y: [min,max]]\n  [grid]\n  [axes]\n  [xlabel: "..."]\n  [ylabel: "..."]\n  [aspect: equal]\n  [alt: "what the picture shows"]\n  ...\n}',
    doc: "`type` is `plane` (2D cartesian) or `numberline` (1D axis); `space3`, `circuit` and `magnet` have their own sections. For `plane`, both `x:` and `y:` are required. For `numberline`, only `x:` is needed. The space config lines can appear anywhere in the block, in any order, alongside state/object/control declarations.\n\nBy default the x and y domains are stretched independently to fill the box, so a circle only looks round if the domains happen to match the box. Add `aspect: equal` when shape matters — unit circles, Argand diagrams, geometry, force diagrams — and one shared scale is used for both axes, letterboxed inside the same space.\n\nOn a plane the domains can use the scene's params, which is how you zoom: `x: [1 - z, 1 + z]` with a slider on `z` closes in on x = 1, and a goal like `when: z < 0.05` asks the student to zoom until the curve looks straight. The grid and tick labels follow the zoom.",
    props: [
      {
        name: 'x',
        type: 'str',
        required: true,
        shows: '[expr, expr]',
        doc: 'x-axis domain; may use params on a plane, to zoom',
      },
      { name: 'y', type: 'str', shows: '[expr, expr]', doc: 'y-axis domain (plane only)' },
      { name: 'grid', type: 'flag', doc: 'draw a background grid (plane only)' },
      {
        name: 'xlabel',
        type: 'str',
        doc: 'x axis title, unit in brackets: `xlabel: "time (min)"`',
      },
      { name: 'ylabel', type: 'str', doc: 'y axis title (plane only)' },
      {
        name: 'axes',
        type: 'flag',
        doc: 'draw axes. they are on by default — write `axes: false` to hide them',
      },
      {
        name: 'aspect',
        type: 'str',
        shows: 'equal',
        doc: 'one scale for both axes, so circles stay round (plane only)',
      },
      {
        name: 'alt',
        type: 'str',
        doc: 'what a screen reader hears: what the picture shows and what the student can change. `dsl verify --standard` asks for one on every main-path scene',
      },
    ],
    example:
      'scene plane {\n  x: [-2, 2]\n  y: [-2, 2]\n  aspect: equal\n  grid\n  axes\n  circle unit = (0, 0) { r: 1, color: primary }\n}',
  },
];
