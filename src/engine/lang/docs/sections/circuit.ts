import type { DocSection } from '../types';
import { PARTS } from '../../spec/circuit';
import { docEntry } from '../../spec';

const HEAD = `scene circuit {
  x: [-1, 9]
  y: [-1, 5]`;

const loop = (part: string, before = '') => `${HEAD}
${before}  battery B = (0, 0) -> (0, 4) { emf: 12, label: "12 V" }
  wire (0, 4) -> (8, 4)
  ${part}
  wire (8, 0) -> (0, 0)
}`;

export const circuitSection: DocSection = {
  id: 'circuit',
  tier: 'circuit',
  title: 'Circuits',
  description:
    "A `scene circuit` is a circuit diagram that actually conducts. Parts sit between two grid points and join wherever their ends meet, so a closed loop of parts is a working circuit. It is solved again after every change: wire colour shows potential (red high, blue low, grey for anything cut off), beads move along every part at a speed set by its current (so they slow down in a branch that carries less and stop in one that carries nothing), lamps fill with the power they take, and meters read live values (in mA or mV when the value is small) with an arrow for a few seconds when a value just went up or down.\n\nEvery named part gives you its readings to use in labels, goals and the scene beside it: `I_R1` is the current through `R1`, `V_R1` the voltage across it and `P_R1` its power, all positive. A `node a` gives `V_a`, its potential above the battery's - terminal. With one battery you also get `Req`, the resistance the battery sees (a figure drawn with `emf: 0` still reads it), and `short` is true while something shorts an ideal battery; the same two come as `Req_B` and `short_B` for a battery named `B`. Readings are worked out, so they can be read but never set.\n\nThe compiler checks the wiring: every end has to meet another part, a part that ends in the middle of a wire is an error (split the wire there) unless the two are never on together, which it works out from `show:` conditions on a `bool` or a `choice` (so a picker can swap between any number of layouts that overlap), and the circuit needs a battery.",
  entries: [
    {
      keyword: 'circuit',
      syntax: 'scene circuit { x: [min, max] y: [min, max] ... }',
      description:
        'The space is drawn to scale with no axes or grid, so `x:` and `y:` just frame the drawing; leave a unit of room around the parts for labels. A `scene plane` beside it on the same slide can read its readings, which is how a circuit drives a live graph. Put the circuit first (or the circuits, see `two circuits`). Add `probe` and the student can tap any two points to read the voltage between them, signed, red lead first.',
      props: [
        { name: 'probe', type: 'flag', description: 'a two-point voltmeter the student taps' },
        {
          name: 'height',
          type: 'flag',
          description:
            'adds a flat | height toggle: the same circuit with potential as height, the battery lifting charge and each resistor dropping it. Drag to turn it',
        },
        {
          name: 'carriers',
          type: 'conventional | electrons | both, or a choice',
          description: 'what the beads stand for, see `carriers`',
        },
      ],
      example: loop('resistor R1 = (8, 4) -> (8, 0) { ohm: 4, label: "4 Ω" }', '  probe\n'),
    },
    {
      keyword: 'two circuits',
      syntax: 'slide { scene circuit { ... } scene circuit { ... } }',
      description:
        "A slide can hold any number of circuits, side by side (two in a row) or stacked, with a worked example beside the student's own. Each is solved on its own, but they share one state like any scenes on a slide, so a `param` of the same name drives both. Every part id has to be unique across the slide, which keeps `I_R1` and `V_R1` unambiguous, and every reading from every circuit is in scope for the scenes after them, for labels, goals and `reading:`. Put all the circuits before any other scene. `Req` and `short` are per circuit, so with two or more circuits write `Req_B` and `short_B` for the battery `B`; each circuit needs exactly one battery for that.",
      example: `lesson "Twice the resistance" {
  slide "Beside your own" {
    id: "beside"
    scene circuit {
      x: [-1, 9]
      y: [-1, 5]
      battery B1 = (0, 0) -> (0, 4) { emf: 12, label: "12 V" }
      wire (0, 4) -> (8, 4)
      resistor R1 = (8, 4) -> (8, 0) { ohm: 4, label: "4 Ω" }
      wire (8, 0) -> (0, 0)
    }
    scene circuit {
      x: [-1, 9]
      y: [-1, 5]
      param r = 8 { range: [1, 12], step: 1 }
      battery B2 = (0, 0) -> (0, 4) { emf: 12, label: "12 V" }
      wire (0, 4) -> (8, 4)
      resistor R2 = (8, 4) -> (8, 0) { ohm: r, label: "\${r} Ω" }
      wire (8, 0) -> (0, 0)
      slider r
    }
    goal "Make yours draw as much current as the worked one" { when: I_R2 == I_R1 }
  }
}`,
    },
    {
      keyword: 'carriers',
      syntax: 'carriers: conventional | electrons | both | <choice>',
      description:
        'Beads show the conventional current by default: out of the + terminal, round the circuit, and back through the battery from - to +. `carriers: electrons` draws the electrons instead, in the charge colour, drifting the opposite way everywhere, inside the battery too. `both` draws the two streams side by side so the student sees they are one flow described two ways. Give it the name of a `choice` whose options are those words and a `picker` flips the view live. Readings do not change: `I_R` is the same current either way.',
      example: loop(
        'resistor R = (8, 4) -> (8, 0) { ohm: 4 }',
        '  carriers: view\n  choice view = "conventional" { options: ["conventional", "electrons", "both"] }\n  picker view { label: "show", labels: ["current", "electrons", "both"] }\n'
      ),
    },
    {
      keyword: 'part label',
      syntax: 'label: "text" | "$tex$"',
      description:
        'A part\'s `label:` is plain text, unless it starts and ends with `$`: then it is TeX, so a subscript works (`"$R_{cd}$"`). A TeX label sits where a plain one would, on the side with room.',
      example: loop('resistor R = (8, 4) -> (8, 0) { ohm: 4, label: "$R_{cd}$" }'),
    },
    {
      keyword: 'inner',
      syntax: 'battery <id> = (x1, y1) -> (x2, y2) { emf: <expr>, rin: <expr>, inner[: <bool>] }',
      description:
        'The solver always counts `rin:`, but the cell is drawn ideal. `inner` draws it the way the book does: a dashed box round the cell with a small resistor labelled `r` beside it, moving with the part. `inner: shown` follows a `bool`, so a toggle can open the cell up. It needs `rin:`.',
      example: `${HEAD}
  bool shown = false
  battery B = (0, 0) -> (0, 4) { emf: 12, rin: 2, signs, inner: shown }
  wire (0, 4) -> (8, 4)
  resistor R = (8, 4) -> (8, 0) { ohm: 4 }
  wire (8, 0) -> (0, 0)
  toggle shown { label: "inside the battery" }
}`,
    },
    ...PARTS.map(docEntry),
  ],
};
