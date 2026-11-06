import type { DocSection } from '../types';
import { MAGNET } from '../../spec/magnet';
import { docEntry } from '../../spec';

export const magnetSection: DocSection = {
  id: 'magnet',
  tier: 'magnet',
  title: 'Magnetic fields',
  description:
    'A `scene magnet` draws magnetic fields to scale and works the field out after every change, the way `scene circuit` works out currents. Wires, bar magnets and uniform fields are the sources; their fields add up as vectors, so two wires, or a wire in the earth\'s field, give the real combined picture, neutral point and all.\n\nThe scene is flat and drawn to scale like a circuit: no axes, `x:` and `y:` just frame it. `unit: cm` (the default) or `unit: m` says what one unit of the scene means, so a distance of 5 is 5 cm. `lines: 8` is how many field lines each source draws (0 draws none, at most 24). `mu: 4 * PI * 1e-7` is the permeability, the default. All of these are written on their own line in the scene, like `probe` is in a circuit.\n\nA wire is the source you will use most. `wire W = (x, y) { I: 3, flow: out }` is a long straight wire going through the page, drawn as a circle with a dot (current out of the page) or a cross (into it). Its field is `B = mu I / (2 pi d)` in circles round it, counter-clockwise seen from the front for `flow: out`, the right-hand rule. `wire W = (x1, y1) -> (x2, y2) { I: 3 }` is a long wire lying in the page, current running from the first end to the second; its field points out of the page on its left, looking along the current, and into it on its right, drawn as a grid of dots and crosses that are bigger and closer near the wire. Name every wire. `I:` is in amps, and `I`, `B`, `dir`, `strength` and every coordinate can use params, so a slider can move a wire, change a current, or flip the earth\'s field. `flow:` can be the name of a `choice` whose options are "in" and "out", so a picker flips the wire.\n\nProbes give readings you can use in labels, goals and `${}` text: `B_P` is the size of the field at probe `P` in tesla (from wires and uniform fields, never from a magnet), `Bx_P`, `By_P` and `Bz_P` its components, and `B_W_P` the part wire `W` makes alone. They are 1e-7 to 1e-3, so write them with `sci(B_P, 2)`. A goal like `when: B_P < 1e-7` asks the student to find the neutral point. Readings are worked out, so they can be read but never set, and they cannot place a source.\n\nField lines are drawn for each wire through the page and each magnet, as `<id>_lines`, and traced through the whole field: a lone wire gives circles spaced wider and wider apart, a magnet loops from N to S, two wires wrap both or crowd between them. Every source, probe and `<id>_lines` works in a step\'s `indicate`, `focus` and `surround`. Field lines are part of the scene, so hide them with `lines: 0`, not `show:`. A `scene plane` beside the magnet scene can read its readings. Put the magnet scene first.',
  entries: [
    {
      keyword: 'scene magnet',
      syntax:
        'scene magnet {\n  x: [min, max]\n  y: [min, max]\n  [unit: cm | m]\n  [lines: <n>]\n  [mu: <expr>]\n  wire <id> = (x, y) { I: <expr>, flow: in | out }\n  wire <id> = (x1, y1) -> (x2, y2) { I: <expr> }\n  field <id> { ... }\n  magnet <id> = (x1, y1) -> (x2, y2)\n  probe <id> = (x, y) { [compass], [arrow] }\n}',
      description:
        'Two wires with sliders for both currents and a probe the student drags to the neutral point between them, where `B_P` goes to zero. A wire is a cross-section (one point, with `flow:`) or a long wire lying in the page (two points). The same keyword `wire` is a circuit wire in `scene circuit`.',
      props: [
        {
          name: 'unit',
          type: 'cm | m',
          description: 'what one unit of the scene means, default cm',
        },
        {
          name: 'lines',
          type: 'number',
          description: 'field lines per source, default 8, 0 for none',
        },
        {
          name: 'mu',
          type: 'expr',
          description: 'permeability, default 4 * PI * 1e-7',
        },
      ],
      example:
        'scene magnet {\n  x: [-10, 10]\n  y: [-6, 6]\n  unit: cm\n  param i1 = 2 { range: [0, 6], step: 0.5 }\n  param i2 = 3 { range: [0, 6], step: 0.5 }\n  param px = 8 { range: [-9, 9], step: 0.1 }\n  wire W1 = (-5, 0) { I: i1, flow: out, label: "${i1} A" }\n  wire W2 = (5, 0) { I: i2, flow: out, label: "${i2} A" }\n  probe P = (px, 0) { compass, arrow, label: "${sci(B_P, 2)} T" }\n  point handle = (px, 0) { drag: x -> px, snap: 0.1 }\n  slider i1 { label: "I1" }\n  slider i2 { label: "I2" }\n}',
    },
    ...MAGNET.map(docEntry),
  ],
};
