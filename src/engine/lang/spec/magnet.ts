import type { ConstructSpec, PropSpec } from './types';
import { OBJECT_COMMON } from './objects';

const MAGNET_COMMON: readonly PropSpec[] = OBJECT_COMMON.filter((p) =>
  ['color', 'show', 'width'].includes(p.name)
);

const HEAD = 'scene magnet {\n  x: [-8, 8]\n  y: [-5, 5]';

export const MAGNET: readonly ConstructSpec[] = [
  {
    keyword: 'field',
    family: 'magnet',
    spaces: ['magnet'],
    ir: 'field',
    syntax:
      'field <id> { B: <expr>, dir: in | out | <degrees> | <choice>, [region: (x0, y0) -> (x1, y1)] }',
    doc: 'A uniform magnetic field of strength `B` tesla, like the earth\'s. `dir: in` or `dir: out` points it into or out of the page (drawn as a grid of x or dot marks); a number is an in-page direction in degrees counter-clockwise from the right, drawn as parallel arrows (0 is to the right, 90 is up). A `choice` with the options "in" and "out" lets a toggle flip it. Without `region:` it fills the whole scene; with it, only that rectangle. It adds to every wire\'s field, so a wire in the earth\'s field has a neutral point where the two cancel.',
    props: [
      { name: 'B', type: 'expr', required: true, doc: 'strength in tesla' },
      {
        name: 'dir',
        type: 'expr',
        required: true,
        shows: 'in | out | degrees | choice',
        doc: 'which way it points',
      },
      {
        name: 'region',
        type: 'expr',
        shows: '(x0, y0) -> (x1, y1)',
        doc: 'the rectangle it fills; the whole scene without it',
      },
    ],
    common: MAGNET_COMMON,
    example: `${HEAD}\n  unit: cm\n  wire W = (0, 0) { I: 10, flow: out }\n  field earth { B: 2e-5, dir: 0 }\n}`,
  },
  {
    keyword: 'magnet',
    family: 'magnet',
    spaces: ['magnet'],
    ir: 'magnet',
    syntax: 'magnet <id> = (x1, y1) -> (x2, y2) { [strength: <expr>] }',
    doc: 'A bar magnet from (x1, y1) to (x2, y2), with its N pole at the first end. Its field is two point poles just inside the ends, so its lines leave the N face and loop round to the S face. `strength:` is the pole strength in A·m (default 1). A magnet is drawn and traced but adds nothing to the tesla readings: its strength is picked to make the picture look right, not taken from the book.',
    props: [{ name: 'strength', type: 'expr', doc: 'pole strength in A·m, default 1' }],
    common: MAGNET_COMMON,
    example: `${HEAD}\n  magnet M = (-3, 0) -> (3, 0)\n}`,
  },
  {
    keyword: 'probe',
    family: 'magnet',
    spaces: ['magnet'],
    ir: 'probe',
    syntax: 'probe <id> = (x, y) { [compass], [arrow], [label: <string>] }',
    doc: 'A point where the field is measured. Its readings are `B_<id>` (the size, in tesla), `Bx_<id>`, `By_<id>` and `Bz_<id>`, and `B_<wire>_<id>` for the part of it that one wire makes. They can be used in labels, goals and `${}` text. `arrow` draws the in-page direction as an arrow whose length follows the size on a log scale; `compass` draws a needle that points along it, N end red. Below 1e-9 tesla the arrow goes and the needle rests: that is the neutral point. Give the position params and a draggable `point` writing them, and the student can walk the probe around; write the point first so the compass is drawn on top of its handle, and give it `r: 11` for a ring round the compass.',
    props: [
      { name: 'compass', type: 'flag', doc: 'a compass needle along the in-page field' },
      { name: 'arrow', type: 'flag', doc: 'an arrow along the in-page field' },
      { name: 'label', type: 'text', doc: 'text beside it, `${}` interpolates' },
    ],
    common: MAGNET_COMMON,
    example: `${HEAD}\n  unit: cm\n  param px = 4 { range: [-7, 7], step: 0.1 }\n  wire W = (0, 0) { I: 3, flow: out }\n  probe P = (px, 0) { compass, arrow, label: "B = \${sci(B_P, 2)} T" }\n  point handle = (px, 0) { drag: x -> px }\n}`,
  },
];
