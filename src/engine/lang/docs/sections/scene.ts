import type { DocSection } from '../types';
import { STATE } from '../../spec/state';
import { docEntry, specOf } from '../../spec';

export const sceneSection: DocSection = {
  id: 'scene',
  title: 'Scene & State',
  description:
    'A Prism file is exactly one `scene <type> { ... }` block. Everything else — space config, state, objects, controls, timeline — lives inside it.',
  entries: [
    docEntry(specOf('scene')),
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
      tier: 'lesson-extras',
      syntax: 'slide "..." {\n  scene <type> { ... }\n  scene <type> { ... }\n}',
      description:
        'A slide can hold any number of scenes, all sharing one state: a param, bool or choice declared in one can be read, dragged, bound and animated from all, and goals, `showme:` and `after:` see it all. Declare each name once. Two scenes back to back sit side by side (stacked on a phone), their controls in one strip; a scene after text is its own block, shown where it is written. A circuit must come first, and only the first scene (or the one beside it) may have steps. Each scene needs its own `alt:`.',
      example:
        'slide "Two views" {\n  scene plane {\n    x: [0, 4]\n    y: [0, 16]\n    alt: "distance against time"\n    param t = 1 { range: [0, 4] }\n    curve s = x^2 { color: primary }\n    point p = (t, t^2) { drag: x -> t, color: accent }\n  }\n  scene plane {\n    x: [0, 4]\n    y: [0, 8]\n    alt: "speed against time"\n    curve v = 2*x { color: primary }\n    point q = (t, 2*t) { color: accent }\n    slider t { label: "time" }\n  }\n  goal "Find when the speed hits 6" { when: t > 2.9 and t < 3.1 }\n}',
    },
    ...STATE.map(docEntry),
  ],
};
