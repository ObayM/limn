import type { ConstructSpec } from './types';

export const STATE: readonly ConstructSpec[] = [
  {
    keyword: 'param',
    family: 'state',
    ir: 'number',
    syntax:
      'param <name> = <number> { [range: [min,max]], [step: <number>], [keep] } or { clock: <rate>, [wrap: <number>] }',
    doc: 'Declares a numeric state variable. Controls (sliders, steppers) and draggable objects write to it; object expressions read from it. The `{ ... }` block is optional, so omit it if there is nothing to configure. `keep` makes the value part of the lesson\'s memory: a later slide with a `keep` param of the same name starts where the student left it (a reload too), and prose can show it with `${recall("name")}`.\n\n`clock:` makes the param move by itself, by the rate every second; the rate can read other params, so a slider sets the speed and 0 stops it, and `wrap: w` keeps the value in [0, w) to drive a phase. Only time moves a clock, so it takes no range, step or keep, no control, drag, timeline step or `showme:` may write it, and no goal or `wait:` may read it. It holds still off screen and under reduced motion.',
    props: [
      {
        name: 'range',
        type: 'list',
        ir: 'min',
        shows: '[number, number]',
        doc: 'min/max bounds for controls',
      },
      { name: 'step', type: 'num', doc: 'discrete step size' },
      {
        name: 'keep',
        type: 'flag',
        doc: 'carry the value to later slides that keep a param of the same name',
      },
      { name: 'clock', type: 'expr', doc: 'rate per second; the param moves on its own' },
      { name: 'wrap', type: 'num', doc: 'with clock, keep the value in [0, wrap)' },
    ],
    example:
      'scene plane {\n  x: [-1.5, 1.5]\n  y: [-1.5, 1.5]\n  aspect: equal\n  param speed = 0.5 { range: [0, 2] }\n  param ph = 0 { clock: speed, wrap: 1 }\n  circle ring = (0, 0) { r: 1 }\n  point q = (cos(2*PI*ph), sin(2*PI*ph)) { color: charge }\n  slider speed { label: "turns per second" }\n}',
  },
  {
    keyword: 'bool',
    family: 'state',
    ir: 'boolean',
    syntax: 'bool <name> = <true|false>',
    doc: 'Declares a boolean state variable. Toggles write to it; `show:` on objects reads from it.',
    props: [],
    example: 'bool showTangent = false',
  },
  {
    keyword: 'choice',
    family: 'state',
    ir: 'enum',
    syntax: 'choice <name> = "<option>" { options: ["a", "b", ...] }',
    doc: 'Declares a string-valued state variable restricted to a fixed set of options. A `picker` control writes to it; object expressions read it and compare with `==`.',
    props: [
      {
        name: 'options',
        type: 'list',
        required: true,
        shows: 'string[]',
        doc: 'the allowed values, required',
      },
    ],
    example: 'choice shape = "circle" { options: ["circle", "square", "triangle"] }',
  },
];
