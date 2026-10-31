import type { DocSection } from '../types';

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
  title: 'Circuits',
  description:
    "A `scene circuit` is a circuit diagram that actually conducts. Parts sit between two grid points and join wherever their ends meet, so a closed loop of parts is a working circuit. It is solved again after every change: wire colour shows potential (red high, blue low, grey for anything cut off), beads move along every part at a speed set by its current (so they slow down in a branch that carries less and stop in one that carries nothing), lamps fill with the power they take, and meters read live values (in mA or mV when the value is small) with an arrow for a few seconds when a value just went up or down.\n\nEvery named part gives you its readings to use in labels, goals and the scene beside it: `I_R1` is the current through `R1`, `V_R1` the voltage across it and `P_R1` its power, all positive. A `node a` gives `V_a`, its potential above the battery's - terminal. With one battery you also get `Req`, the resistance the battery sees, and `short` is true while something shorts an ideal battery. Readings are worked out, so they can be read but never set.\n\nThe compiler checks the wiring: every end has to meet another part, a part that ends in the middle of a wire is an error (split the wire there), and the circuit needs a battery.",
  entries: [
    {
      keyword: 'circuit',
      syntax: 'scene circuit { x: [min, max] y: [min, max] ... }',
      description:
        'The space is drawn to scale with no axes or grid, so `x:` and `y:` just frame the drawing; leave a unit of room around the parts for labels. A `scene plane` beside it on the same slide can read its readings, which is how a circuit drives a live graph. Put the circuit first. Add `probe` and the student can tap any two points to read the voltage between them, signed, red lead first.',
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
      keyword: 'battery',
      syntax: 'battery <id> = (x1, y1) -> (x2, y2) { emf: <expr>, [rin: <expr>] }',
      description:
        'The arrow points at the + terminal, the long plate. `rin:` is the internal resistance; without it the battery is ideal, and a wire straight across it is a short. `signs` writes + and - beside the plates, for a student who has not learned which plate is which. A battery cannot be flipped by a negative `emf:`; draw two batteries the two ways round and pick one with `show:`.',
      props: [
        { name: 'emf', type: 'expr', description: 'volts', required: true },
        { name: 'rin', type: 'expr', description: 'internal resistance in ohms' },
        { name: 'signs', type: 'flag', description: 'mark the terminals + and -' },
        { name: 'label', type: 'string', description: 'text beside it, `${}` interpolates' },
      ],
      example: loop('resistor R = (8, 4) -> (8, 0) { ohm: 4 }'),
    },
    {
      keyword: 'resistor',
      syntax: 'resistor <id> = (x1, y1) -> (x2, y2) { ohm: <expr> }',
      description: '`ohm:` can use state, so a slider changes the resistance live.',
      props: [
        { name: 'ohm', type: 'expr', description: 'resistance', required: true },
        { name: 'label', type: 'string', description: 'text beside it' },
      ],
      example: loop(
        'resistor R = (8, 4) -> (8, 0) { ohm: r, label: "${r} Ω" }\n  slider r',
        '  param r = 4 { range: [1, 12] }\n'
      ),
    },
    {
      keyword: 'lamp',
      syntax: 'lamp <id> = (x1, y1) -> (x2, y2) { ohm: <expr>, [full: <watts>] }',
      description:
        'A lamp is a resistor that shows its power as a fill. By default the brightest lamp at the start is full, so dimming and brightening read as changes from there; `full:` fixes the power that counts as fully lit.',
      props: [
        { name: 'ohm', type: 'expr', description: 'resistance', required: true },
        { name: 'full', type: 'number', description: 'watts at full brightness' },
      ],
      example: loop('lamp L = (8, 4) -> (8, 0) { ohm: 6 }'),
    },
    {
      keyword: 'rheostat',
      syntax: 'rheostat <id> = (x1, y1) -> (x2, y2) { ohm: <expr> }',
      description:
        'A variable resistor, drawn with the arrow. Bind `ohm:` to a param and add a slider.',
      props: [{ name: 'ohm', type: 'expr', description: 'resistance', required: true }],
      example: loop(
        'rheostat Rh = (8, 4) -> (8, 0) { ohm: r }\n  slider r',
        '  param r = 6 { range: [0, 12] }\n'
      ),
    },
    {
      keyword: 'switch',
      syntax: 'switch <id> = (x1, y1) -> (x2, y2) { closed: <bool | expr> }',
      description:
        'Give `closed:` a `bool` and the student can tap the switch to flip it. A constant or an expression makes a switch the student cannot touch.',
      props: [
        {
          name: 'closed',
          type: 'bool or expr',
          description: 'whether it conducts',
          required: true,
        },
      ],
      example: `${HEAD}
  bool k = false
  battery B = (0, 0) -> (0, 4) { emf: 12 }
  switch S = (0, 4) -> (8, 4) { closed: k }
  lamp L = (8, 4) -> (8, 0) { ohm: 6 }
  wire (8, 0) -> (0, 0)
}`,
    },
    {
      keyword: 'wire',
      syntax: 'wire [<id> =] (x1, y1) -> (x2, y2) [-> (x3, y3) ...]',
      description:
        'A wire can bend through any number of points. It needs no name; name a straight piece if you want its current, like `I_w`.',
      example: `${HEAD}
  battery B = (0, 0) -> (0, 4) { emf: 6 }
  wire (0, 4) -> (8, 4) -> (8, 2)
  resistor R = (8, 2) -> (8, 0) { ohm: 3 }
  wire (8, 0) -> (0, 0)
}`,
    },
    {
      keyword: 'ammeter',
      syntax: 'ammeter <id> = (x1, y1) -> (x2, y2)',
      description: 'An ideal ammeter: no resistance, and its reading shows beside it.',
      example: loop('ammeter A = (8, 4) -> (8, 2)\n  resistor R = (8, 2) -> (8, 0) { ohm: 4 }'),
    },
    {
      keyword: 'voltmeter',
      syntax: 'voltmeter <id> = (x1, y1) -> (x2, y2)',
      description:
        'An ideal voltmeter: it takes no current, so it changes nothing, and reads the voltage between its two ends. Draw it beside the part it measures with its own wires.',
      example: `${HEAD}
  battery B = (0, 0) -> (0, 4) { emf: 12 }
  wire (0, 4) -> (6, 4)
  resistor R = (6, 4) -> (6, 0) { ohm: 4 }
  wire (6, 4) -> (8, 4)
  voltmeter V = (8, 4) -> (8, 0)
  wire (8, 0) -> (6, 0) -> (0, 0)
}`,
    },
    {
      keyword: 'node',
      syntax: 'node <id> = (x, y) { [label: <string>] }',
      description:
        'Names a point where parts meet and draws it with its name, so `V_a` reads its potential.',
      example: `${HEAD}
  battery B = (0, 0) -> (0, 4) { emf: 12 }
  wire (0, 4) -> (8, 4)
  resistor R1 = (8, 4) -> (8, 2) { ohm: 2 }
  resistor R2 = (8, 2) -> (8, 0) { ohm: 4 }
  wire (8, 0) -> (0, 0)
  node a = (8, 2)
  label at (4, 2) = "V at a = \${V_a} V" { anchor: middle }
}`,
    },
  ],
};
