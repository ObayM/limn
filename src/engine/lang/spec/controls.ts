import type { ConstructSpec } from './types';

export const CONTROLS: readonly ConstructSpec[] = [
  {
    keyword: 'slider',
    family: 'control',
    ir: 'slider',
    syntax: 'slider <bind> { [label: "text"], [min: <n>], [max: <n>], [step: <n>] }',
    doc: "A horizontal slider bound to a numeric state variable. `min`/`max` override the param's range.",
    props: [
      { name: 'label', type: 'str' },
      { name: 'min', type: 'num' },
      { name: 'max', type: 'num' },
      { name: 'step', type: 'num' },
    ],
    example:
      'param t = 0 { range: [-3, 3] }\nslider t { label: "move the point", min: -3, max: 3 }',
  },
  {
    keyword: 'toggle',
    family: 'control',
    ir: 'toggle',
    syntax: 'toggle <bind> { [label: "text"] }',
    doc: 'An on/off switch bound to a boolean state variable.',
    props: [{ name: 'label', type: 'str' }],
    example: 'bool showTangent = false\ntoggle showTangent { label: "show tangent line" }',
  },
  {
    keyword: 'stepper',
    family: 'control',
    ir: 'stepper',
    syntax: 'stepper <bind> { [label: "text"], [step: <n>] }',
    doc: 'A − / + stepper bound to a numeric state variable.',
    props: [
      { name: 'label', type: 'str' },
      { name: 'step', type: 'num' },
    ],
    example: 'param n = 4 { range: [1, 40], step: 1 }\nstepper n { label: "rectangles", step: 1 }',
  },
  {
    keyword: 'picker',
    family: 'control',
    ir: 'picker',
    syntax: 'picker <bind> { [label: "text"], [labels: ["...", "..."]] }',
    doc: 'A row of pill buttons bound to a `choice` state variable, one per option. The buttons show the option values; `labels:` gives them other text, one string per option in order, for when the values are keywords the scene reads (like `carriers`) or the lesson is not in English.',
    props: [
      { name: 'label', type: 'str' },
      { name: 'labels', type: 'expr', shows: 'list' },
    ],
    example:
      'choice shape = "circle" { options: ["circle", "square", "triangle"] }\npicker shape { label: "pick a shape" }',
  },
  {
    keyword: 'button',
    family: 'control',
    ir: 'button',
    syntax:
      'button "label" { [set: {k: v}], [step: {k: v}], [animate: {k: v}], [toggle: "key"], [dur: <ms>], [ease: <curve>] }',
    doc: 'A pressable button that fires one or more actions. `set` = instant assignment; `step` = increment; `animate` = smooth tween; `toggle` = flip a boolean. Easing: `linear`, `easeIn`, `easeOut`, `easeInOut`.',
    props: [
      { name: 'set', type: 'dict', shows: '{ key: value }', doc: 'instantly set state keys' },
      { name: 'step', type: 'dict', shows: '{ key: delta }', doc: 'increment state keys' },
      {
        name: 'animate',
        type: 'dict',
        shows: '{ key: target }',
        doc: 'tween state keys to target values',
      },
      { name: 'toggle', type: 'id', shows: 'string', doc: 'flip a boolean state key' },
      {
        name: 'dur',
        type: 'num',
        ir: 'duration',
        shows: 'ms',
        doc: 'animation duration (default 600ms)',
      },
      {
        name: 'ease',
        type: { enum: ['linear', 'easeIn', 'easeOut', 'easeInOut'] },
        doc: 'easing curve for animate',
      },
    ],
    example:
      'param t = 0 { range: [-3, 3] }\nbutton "reset" { set: { t: 0 } }\nbutton "play" { animate: { t: 3 }, dur: 2000, ease: easeInOut }',
  },
];
