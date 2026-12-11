import type { DocSection } from '../types';
import { FLOW } from '../../spec/diagram';
import { docEntry } from '../../spec';

export const flowSection: DocSection = {
  id: 'flow',
  tier: 'flow',
  title: 'Flows',
  description:
    'A `scene flow` is boxes joined by arrows that lay themselves out: a chain of causes, a tree of kinds, a feedback loop, a web of effects. There is no `x:` or `y:` and no coordinates, the compiler places every box and sizes the scene. Use it when the point is "this leads to that": how a disease develops, how a drug works, why a sign appears, how one event led to the next. Steps build it up box by box with `add:`, and `cut:` lets the learner break a link and watch what stops.',
  entries: [
    {
      keyword: 'flow',
      syntax:
        'scene flow {\n  [layout: auto | chain | tree | cycle | layered]\n  [direction: down | right]\n  box <id> = "short phrase"\n  <id> -> <id> { [label], [cut] }\n  ...state, controls and steps\n}',
      description:
        'Declare each box with an id and a short phrase, then join ids with `->`. The layout picks itself: one loop through every box is drawn as a cycle, anything else in layers, top to bottom (`direction: right` runs left to right, in Arabic too). `layout:` only checks the shape you meant, so leave it out unless you want that check. A flow holds boxes, arrows, state, controls and steps; it draws nothing else, so put any other words in a box, on an arrow with `label:`, or in the prose around the scene. At most 12 boxes.',
      example: `scene flow {
  box high = "Blood glucose rises"
  box ins = "Pancreas releases insulin"
  box take = "Cells take up glucose"
  box low = "Blood glucose falls"
  box glu = "Pancreas releases glucagon"
  box liver = "Liver releases glucose"
  high -> ins -> take -> low -> glu -> liver -> high
}`,
    },
    {
      keyword: 'built step by step',
      syntax: 'step "..." { add: [box ids], focus: [ids] }',
      description:
        'A box named in a step\'s `add:` stays hidden until that step, and each arrow shows once both of its boxes are in. `focus`, `indicate` and `surround` take box ids and arrow ids (`a_b`).',
      example: `scene flow {
  box cause = "Uterus fails to contract"
  box open = "Placental site vessels stay open"
  box bleed = "Postpartum haemorrhage" { color: primary }
  cause -> open -> bleed
  step "After birth the uterus should clamp down." { add: [cause] }
  step "If it stays soft, the vessels stay open." { add: [open] }
  step "And she bleeds." { add: [bleed], indicate: [bleed] }
}`,
    },
    ...FLOW.map(docEntry),
  ],
};
