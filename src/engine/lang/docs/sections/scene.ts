import type { DocSection } from '../types';

export const sceneSection: DocSection = {
  id: 'scene',
  title: 'Scene & State',
  description:
    'A Prism file is exactly one `scene <type> { ... }` block. Everything else — space config, state, objects, controls, timeline — lives inside it.',
  entries: [
    {
      keyword: 'scene',
      syntax:
        'scene <type> {\n  x: [min,max]\n  [y: [min,max]]\n  [grid]\n  [axes]\n  [aspect: equal]\n  [alt: "what the picture shows"]\n  ...\n}',
      description:
        "`type` is `plane` (2D cartesian) or `numberline` (1D axis); `space3` and `circuit` have their own sections. For `plane`, both `x:` and `y:` are required. For `numberline`, only `x:` is needed. The space config lines can appear anywhere in the block, in any order, alongside state/object/control declarations.\n\nBy default the x and y domains are stretched independently to fill the box, so a circle only looks round if the domains happen to match the box. Add `aspect: equal` when shape matters — unit circles, Argand diagrams, geometry, force diagrams — and one shared scale is used for both axes, letterboxed inside the same space.\n\nOn a plane the domains can use the scene's params, which is how you zoom: `x: [1 - z, 1 + z]` with a slider on `z` closes in on x = 1, and a goal like `when: z < 0.05` asks the student to zoom until the curve looks straight. The grid and tick labels follow the zoom.",
      props: [
        {
          name: 'x',
          type: '[expr, expr]',
          description: 'x-axis domain; may use params on a plane, to zoom',
          required: true,
        },
        { name: 'y', type: '[expr, expr]', description: 'y-axis domain (plane only)' },
        { name: 'grid', type: 'flag', description: 'draw a background grid (plane only)' },
        {
          name: 'axes',
          type: 'flag',
          description: 'draw axes. they are on by default — write `axes: false` to hide them',
        },
        {
          name: 'aspect',
          type: 'equal',
          description: 'one scale for both axes, so circles stay round (plane only)',
        },
        {
          name: 'alt',
          type: 'string',
          description:
            'what a screen reader hears: what the picture shows and what the student can change. `dsl verify --standard` asks for one on every main-path scene',
        },
      ],
      example:
        'scene plane {\n  x: [-2, 2]\n  y: [-2, 2]\n  aspect: equal\n  grid\n  axes\n  circle unit = (0, 0) { r: 1, color: primary }\n}',
    },
    {
      keyword: 'axis titles',
      syntax: 'x: [min, max] { name: "<symbol>", unit: "<unit>", quantity: <role or colour> }',
      description:
        'Names an axis at its arrow, as `I (A)`: a latin symbol in italics, coloured by `quantity:`. Give `name:`, `unit:` or both. A tick under the title gives way. Plane and numberline (`x:` only).',
      example:
        'scene plane {\n  x: [0, 10] { name: "t", unit: "s" }\n  y: [0, 6] { name: "I", unit: "A", quantity: current }\n  grid\n  axes\n  curve i = 3 { color: current }\n}',
    },
    {
      keyword: 'linked views',
      syntax: 'slide "..." {\n  scene <type> { ... }\n  scene <type> { ... }\n}',
      description:
        'A slide can hold any number of scenes, all sharing one state: a param, bool or choice declared in one can be read, dragged, bound and animated from all, and goals, `showme:` and `after:` see it all. Declare each name once. Two scenes back to back sit side by side (stacked on a phone), their controls in one strip; a scene after text is its own block, shown where it is written. A circuit must come first, and only the first scene (or the one beside it) may have steps. Each scene needs its own `alt:`.',
      example:
        'slide "Two views" {\n  scene plane {\n    x: [0, 4]\n    y: [0, 16]\n    alt: "distance against time"\n    param t = 1 { range: [0, 4] }\n    curve s = x^2 { color: primary }\n    point p = (t, t^2) { drag: x -> t, color: accent }\n  }\n  scene plane {\n    x: [0, 4]\n    y: [0, 8]\n    alt: "speed against time"\n    curve v = 2*x { color: primary }\n    point q = (t, 2*t) { color: accent }\n    slider t { label: "time" }\n  }\n  goal "Find when the speed hits 6" { when: t > 2.9 and t < 3.1 }\n}',
    },
    {
      keyword: 'param',
      syntax:
        'param <name> = <number> { [range: [min,max]], [step: <number>], [keep] } or { clock: <rate>, [wrap: <number>] }',
      description:
        'Declares a numeric state variable. Controls (sliders, steppers) and draggable objects write to it; object expressions read from it. The `{ ... }` block is optional, so omit it if there is nothing to configure. `keep` makes the value part of the lesson\'s memory: a later slide with a `keep` param of the same name starts where the student left it (a reload too), and prose can show it with `${recall("name")}`.\n\n`clock:` makes the param move by itself, by the rate every second; the rate can read other params, so a slider sets the speed and 0 stops it, and `wrap: w` keeps the value in [0, w) to drive a phase. Only time moves a clock, so it takes no range, step or keep, no control, drag, timeline step or `showme:` may write it, and no goal or `wait:` may read it. It holds still off screen and under reduced motion.',
      props: [
        { name: 'range', type: '[number, number]', description: 'min/max bounds for controls' },
        { name: 'step', type: 'number', description: 'discrete step size' },
        {
          name: 'keep',
          type: 'flag',
          description: 'carry the value to later slides that keep a param of the same name',
        },
        { name: 'clock', type: 'expr', description: 'rate per second; the param moves on its own' },
        { name: 'wrap', type: 'number', description: 'with clock, keep the value in [0, wrap)' },
      ],
      example:
        'scene plane {\n  x: [-1.5, 1.5]\n  y: [-1.5, 1.5]\n  aspect: equal\n  param speed = 0.5 { range: [0, 2] }\n  param ph = 0 { clock: speed, wrap: 1 }\n  circle ring = (0, 0) { r: 1 }\n  point q = (cos(2*PI*ph), sin(2*PI*ph)) { color: charge }\n  slider speed { label: "turns per second" }\n}',
    },
    {
      keyword: 'bool',
      syntax: 'bool <name> = <true|false>',
      description:
        'Declares a boolean state variable. Toggles write to it; `show:` on objects reads from it.',
      example: 'bool showTangent = false',
    },
    {
      keyword: 'choice',
      syntax: 'choice <name> = "<option>" { options: ["a", "b", ...] }',
      description:
        'Declares a string-valued state variable restricted to a fixed set of options. A `picker` control writes to it; object expressions read it and compare with `==`.',
      props: [
        {
          name: 'options',
          type: 'string[]',
          description: 'the allowed values, required',
          required: true,
        },
      ],
      example: 'choice shape = "circle" { options: ["circle", "square", "triangle"] }',
    },
  ],
};
