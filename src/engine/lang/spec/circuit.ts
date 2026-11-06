import type { ConstructSpec, PropSpec } from './types';
import { OBJECT_COMMON } from './objects';

// every part takes signs here so emitPart can say why only a battery has terminals to mark
export const PART_COMMON: readonly PropSpec[] = [...OBJECT_COMMON, { name: 'signs', type: 'flag' }];

export const PARTS: readonly ConstructSpec[] = [
  {
    keyword: 'battery',
    family: 'circuit',
    spaces: ['circuit'],
    ir: 'part',
    syntax: 'battery <id> = (x1, y1) -> (x2, y2) { emf: <expr>, [rin: <expr>] }',
    doc: 'The arrow points at the + terminal, the long plate. `rin:` is the internal resistance; without it the battery is ideal, and a wire straight across it is a short. `inner` draws that resistance the way the book does, a dashed box round the cell with a small resistor labelled r inside it; `inner: <bool>` follows a state `bool`, so a toggle can show it, and it needs `rin:`. `signs` writes + and - beside the plates, for a student who has not learned which plate is which. A battery cannot be flipped by a negative `emf:`; draw two batteries the two ways round and pick one with `show:`.',
    props: [
      { name: 'emf', type: 'expr', required: true, doc: 'volts' },
      { name: 'rin', type: 'expr', doc: 'internal resistance in ohms' },
      {
        name: 'inner',
        type: 'flag',
        shows: 'flag or bool',
        doc: 'draw the internal resistance: a dashed box round the cell with r inside. needs rin:',
      },
      { name: 'signs', type: 'flag', doc: 'mark the terminals + and -' },
      { name: 'label', type: 'text', doc: 'text beside it, `${}` interpolates' },
    ],
    common: PART_COMMON,
    example:
      'scene circuit {\n  x: [-1, 9]\n  y: [-1, 5]\n  battery B = (0, 0) -> (0, 4) { emf: 12, label: "12 V" }\n  wire (0, 4) -> (8, 4)\n  resistor R = (8, 4) -> (8, 0) { ohm: 4 }\n  wire (8, 0) -> (0, 0)\n}',
  },
  {
    keyword: 'resistor',
    family: 'circuit',
    spaces: ['circuit'],
    ir: 'part',
    syntax: 'resistor <id> = (x1, y1) -> (x2, y2) { ohm: <expr> }',
    doc: '`ohm:` can use state, so a slider changes the resistance live.',
    props: [
      { name: 'ohm', type: 'expr', required: true, doc: 'resistance' },
      { name: 'label', type: 'text', doc: 'text beside it' },
    ],
    common: PART_COMMON,
    example:
      'scene circuit {\n  x: [-1, 9]\n  y: [-1, 5]\n  param r = 4 { range: [1, 12] }\n  battery B = (0, 0) -> (0, 4) { emf: 12, label: "12 V" }\n  wire (0, 4) -> (8, 4)\n  resistor R = (8, 4) -> (8, 0) { ohm: r, label: "${r} Ω" }\n  slider r\n  wire (8, 0) -> (0, 0)\n}',
  },
  {
    keyword: 'lamp',
    family: 'circuit',
    spaces: ['circuit'],
    ir: 'part',
    syntax: 'lamp <id> = (x1, y1) -> (x2, y2) { ohm: <expr>, [full: <watts>] }',
    doc: 'A lamp is a resistor that shows its power as a fill. By default the brightest lamp at the start is full, so dimming and brightening read as changes from there; `full:` fixes the power that counts as fully lit.',
    props: [
      { name: 'ohm', type: 'expr', required: true, doc: 'resistance' },
      { name: 'full', type: 'num', doc: 'watts at full brightness' },
      { name: 'label', type: 'text' },
    ],
    common: PART_COMMON,
    example:
      'scene circuit {\n  x: [-1, 9]\n  y: [-1, 5]\n  battery B = (0, 0) -> (0, 4) { emf: 12, label: "12 V" }\n  wire (0, 4) -> (8, 4)\n  lamp L = (8, 4) -> (8, 0) { ohm: 6 }\n  wire (8, 0) -> (0, 0)\n}',
  },
  {
    keyword: 'rheostat',
    family: 'circuit',
    spaces: ['circuit'],
    ir: 'part',
    syntax: 'rheostat <id> = (x1, y1) -> (x2, y2) { ohm: <expr> }',
    doc: 'A variable resistor, drawn with the arrow. Bind `ohm:` to a param and add a slider.',
    props: [
      { name: 'ohm', type: 'expr', required: true, doc: 'resistance' },
      { name: 'label', type: 'text' },
    ],
    common: PART_COMMON,
    example:
      'scene circuit {\n  x: [-1, 9]\n  y: [-1, 5]\n  param r = 6 { range: [0, 12] }\n  battery B = (0, 0) -> (0, 4) { emf: 12, label: "12 V" }\n  wire (0, 4) -> (8, 4)\n  rheostat Rh = (8, 4) -> (8, 0) { ohm: r }\n  slider r\n  wire (8, 0) -> (0, 0)\n}',
  },
  {
    keyword: 'switch',
    family: 'circuit',
    spaces: ['circuit'],
    ir: 'part',
    syntax: 'switch <id> = (x1, y1) -> (x2, y2) { closed: <bool | expr> }',
    doc: 'Give `closed:` a `bool` and the student can tap the switch to flip it. A constant or an expression makes a switch the student cannot touch.',
    props: [
      {
        name: 'closed',
        type: 'expr',
        required: true,
        shows: 'bool or expr',
        doc: 'whether it conducts',
      },
      { name: 'label', type: 'text' },
    ],
    common: PART_COMMON,
    example:
      'scene circuit {\n  x: [-1, 9]\n  y: [-1, 5]\n  bool k = false\n  battery B = (0, 0) -> (0, 4) { emf: 12 }\n  switch S = (0, 4) -> (8, 4) { closed: k }\n  lamp L = (8, 4) -> (8, 0) { ohm: 6 }\n  wire (8, 0) -> (0, 0)\n}',
  },
  {
    keyword: 'switch2',
    family: 'circuit',
    spaces: ['circuit'],
    ir: 'part',
    syntax:
      'switch2 <id> = (x1, y1) -> (x2, y2) -> (x3, y3) { to: <bool | expr>, [open: <bool | expr>] }',
    doc: 'A two-way switch, drawn the way the book does it: a lever on a common terminal that rests on one of two contacts. The path has the pivot in the middle, so the first and last points are the two throws. `to:` picks the throw: false is the first point, true the last. Give `to:` a `bool` and the student can tap the lever to flip it; an expression makes it a switch the student cannot touch. `I_<id>` is the current through the lever. Without `open:` a switch2 is always on one throw or the other. `open:` is a bool or expression, and while it is true the lever rests midway between the throws and touches neither, so no current flows through it; `open:` wins over `to:`, and tapping still flips only `to:`.',
    props: [
      {
        name: 'to',
        type: 'expr',
        required: true,
        shows: 'bool or expr',
        ir: 'thrown',
        doc: 'false rests the lever on the first point, true on the last',
      },
      {
        name: 'open',
        type: 'expr',
        shows: 'bool or expr',
        doc: 'while true the lever rests midway, on neither throw, and nothing flows',
      },
      { name: 'label', type: 'text' },
    ],
    common: PART_COMMON,
    example:
      'scene circuit {\n  x: [-1, 9]\n  y: [-2, 6]\n  bool up = false\n  bool off = false\n  battery B = (0, 0) -> (0, 4) { emf: 12 }\n  wire (0, 4) -> (3, 4)\n  switch2 S = (6, 5) -> (3, 4) -> (6, 3) { to: up, open: off }\n  lamp L1 = (6, 5) -> (8, 5) { ohm: 6 }\n  lamp L2 = (6, 3) -> (8, 3) { ohm: 12 }\n  wire (8, 5) -> (8, 3)\n  wire (8, 3) -> (8, 0) -> (0, 0)\n  toggle off { label: "lever in the middle" }\n}',
  },
  {
    keyword: 'wire',
    family: 'circuit',
    spaces: ['circuit', 'magnet'],
    ir: 'part',
    syntax:
      'wire [<id> =] (x1, y1) -> (x2, y2) [-> (x3, y3) ...]\nin a scene magnet: wire <id> = (x, y) { I: <expr>, flow: in | out }  OR  wire <id> = (x1, y1) -> (x2, y2) { I: <expr> }',
    doc: 'A wire can bend through any number of points. It needs no name; name a straight piece if you want its current, like `I_w`. In a `scene magnet` a wire is a source of magnetic field: one point is a long straight wire going through the page, `flow:` saying whether its current runs `in` or `out`; two points are a long wire lying in the page, its current running from the first to the second. `I:` is in amps.',
    props: [
      { name: 'label', type: 'text' },
      { name: 'I', type: 'expr', ir: false, spaces: ['magnet'], doc: 'amps, a scene magnet only' },
      {
        name: 'flow',
        type: 'id',
        ir: false,
        spaces: ['magnet'],
        shows: 'in | out | choice',
        doc: 'a scene magnet only: which way a one-point wire carries its current through the page',
      },
    ],
    common: PART_COMMON,
    example:
      'scene circuit {\n  x: [-1, 9]\n  y: [-1, 5]\n  battery B = (0, 0) -> (0, 4) { emf: 6 }\n  wire (0, 4) -> (8, 4) -> (8, 2)\n  resistor R = (8, 2) -> (8, 0) { ohm: 3 }\n  wire (8, 0) -> (0, 0)\n}',
  },
  {
    keyword: 'ammeter',
    family: 'circuit',
    spaces: ['circuit'],
    ir: 'part',
    syntax: 'ammeter <id> = (x1, y1) -> (x2, y2)',
    doc: 'An ideal ammeter: no resistance, and its reading shows beside it.',
    props: [
      { name: 'label', type: 'text' },
      {
        name: 'blind',
        type: 'flag',
        doc: 'draw the meter with ? for its reading, so a question can ask what it reads',
      },
    ],
    common: PART_COMMON,
    example:
      'scene circuit {\n  x: [-1, 9]\n  y: [-1, 5]\n  battery B = (0, 0) -> (0, 4) { emf: 12, label: "12 V" }\n  wire (0, 4) -> (8, 4)\n  ammeter A = (8, 4) -> (8, 2)\n  resistor R = (8, 2) -> (8, 0) { ohm: 4 }\n  wire (8, 0) -> (0, 0)\n}',
  },
  {
    keyword: 'voltmeter',
    family: 'circuit',
    spaces: ['circuit'],
    ir: 'part',
    syntax: 'voltmeter <id> = (x1, y1) -> (x2, y2)',
    doc: 'An ideal voltmeter: it takes no current, so it changes nothing, and reads the voltage between its two ends. Draw it beside the part it measures with its own wires.',
    props: [
      { name: 'label', type: 'text' },
      {
        name: 'blind',
        type: 'flag',
        doc: 'draw the meter with ? for its reading, so a question can ask what it reads',
      },
    ],
    common: PART_COMMON,
    example:
      'scene circuit {\n  x: [-1, 9]\n  y: [-1, 5]\n  battery B = (0, 0) -> (0, 4) { emf: 12 }\n  wire (0, 4) -> (6, 4)\n  resistor R = (6, 4) -> (6, 0) { ohm: 4 }\n  wire (6, 4) -> (8, 4)\n  voltmeter V = (8, 4) -> (8, 0)\n  wire (8, 0) -> (6, 0) -> (0, 0)\n}',
  },
  {
    keyword: 'node',
    family: 'circuit',
    spaces: ['circuit'],
    ir: 'part',
    syntax: 'node <id> = (x, y) { [label: <string>] }',
    doc: 'Names a point where parts meet and draws it with its name, so `V_a` reads its potential.',
    props: [{ name: 'label', type: 'text' }],
    common: PART_COMMON,
    example:
      'scene circuit {\n  x: [-1, 9]\n  y: [-1, 5]\n  battery B = (0, 0) -> (0, 4) { emf: 12 }\n  wire (0, 4) -> (8, 4)\n  resistor R1 = (8, 4) -> (8, 2) { ohm: 2 }\n  resistor R2 = (8, 2) -> (8, 0) { ohm: 4 }\n  wire (8, 0) -> (0, 0)\n  node a = (8, 2)\n  label at (4, 2) = "V at a = ${V_a} V" { anchor: middle }\n}',
  },
];
