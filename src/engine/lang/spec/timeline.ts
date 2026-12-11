import type { ConstructSpec } from './types';

export const TIMELINE: readonly ConstructSpec[] = [
  {
    keyword: 'step',
    family: 'timeline',
    ir: 'step',
    syntax:
      'step ["narrate text"] { [set: {k: v}], [animate: {k: v}], [dur: <ms>], [ease: <curve>], [hint: "..."], [wait: <condition>], [indicate: [ids]], [focus: [ids]], [surround: [ids]], [add: [ids]] }',
    doc: 'One beat in the timeline. The learner presses play to advance. Narrate text appears as a caption. Steps accumulate — state set in step 1 stays in step 2. `hint` adds an optional nudge behind a "Hint" button, for a step that isn\'t obvious on its own. `wait` holds the timeline on this step until the condition is true, so a step can ask the learner to do something ("now shrink the gap") before the story moves on. An exercise with `after: <n>` stays hidden until the timeline reaches step n, which is how a question appears partway through a worked example.\n\nSteps can also point at things. `indicate` gives the named objects a short pulse, `focus` dims everything else, and `surround` draws a dashed ring round an object, for as long as the step is showing, in 3D and on a numberline too. `add` builds a picture up: the named objects stay hidden until this step and show from then on, so each step can bring in the next part (in a flow, an arrow shows once both its boxes have). Separately, hovering a coloured word in the prose (a colour role, see `role`) pulses every object playing that role.',
    props: [
      { name: 'set', type: 'dict' },
      { name: 'animate', type: 'dict' },
      { name: 'dur', type: 'num', ir: 'duration' },
      { name: 'ease', type: { enum: ['linear', 'easeIn', 'easeOut', 'easeInOut'] } },
      { name: 'hint', type: 'str', doc: 'nudge shown behind a Hint button on this step' },
      {
        name: 'wait',
        type: 'expr',
        shows: 'condition',
        doc: 'hold on this step until the condition over scene state is true',
      },
      {
        name: 'indicate',
        type: 'expr',
        shows: '[ids]',
        doc: 'pulse these objects during the step',
      },
      { name: 'focus', type: 'expr', shows: '[ids]', doc: 'dim everything except these objects' },
      { name: 'surround', type: 'expr', shows: '[ids]', doc: 'ring these objects during the step' },
      {
        name: 'add',
        type: 'expr',
        shows: '[ids]',
        ir: false,
        doc: 'hide these objects until this step, then show them for good',
      },
    ],
    example:
      'param t = 0 { range: [-3, 3] }\nbool showTangent = false\nstep "here\'s f(x) = x²"\nstep "the tangent at x=t has slope 2t" { set: { showTangent: true }, hint: "slope of x² at x=t is 2t" }\nstep "watch the slope change" { animate: { t: 3 }, dur: 2000, ease: easeInOut }',
  },
];
