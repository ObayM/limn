import type { ConstructSpec } from './types';

export const BODY: readonly ConstructSpec[] = [
  {
    keyword: 'definition',
    family: 'body',
    syntax: 'definition ["Title"] {\n  [source: "..."]\n  > text...\n}',
    doc: 'A boxed definition, for wording the student should be able to quote back. It is a slide item like prose, so it sits wherever you write it: above the scene, below it, or between two paragraphs. The title is optional (the box says "Definition" without one) and `source:` says where the wording comes from, like a textbook page. Inside go `>` lines, the same as prose: markdown, `$math$`, lists, tables, colour roles and `${answer(...)}` all work. `trap`, `tip`, `note` and `more` are the same shape with a different job.',
    props: [
      {
        name: 'source',
        type: 'str',
        doc: 'where the wording comes from, shown small under the text',
      },
    ],
    example:
      'definition "Electric current" {\n  source: "Physics textbook, p. 14"\n  > The charge that passes a point in a wire **each second**: $I = \\frac{Q}{t}$.\n}',
  },
  {
    keyword: 'trap',
    family: 'body',
    syntax: 'trap ["Title"] {\n  > text...\n}',
    doc: 'A warning box for the mistake most students make at this exact point. Same shape as `definition`. Put it where the wrong idea would form, not in a list at the end of the lesson.',
    props: [],
    example:
      'trap "Current is not used up" {\n  > The same current flows into a lamp and out of it. What the lamp takes is **energy**, not charge.\n}',
  },
  {
    keyword: 'tip',
    family: 'body',
    syntax: 'tip ["Title"] {\n  > text...\n}',
    doc: 'A shortcut or a way to remember something. Same shape as `definition`.',
    props: [],
    example:
      'tip {\n  > On a current-time graph, the charge that passed is the **area** under the line.\n}',
  },
  {
    keyword: 'note',
    family: 'body',
    syntax: 'note ["Title"] {\n  > text...\n}',
    doc: 'A quiet aside: a convention, a unit, something worth knowing that is not the main point. Same shape as `definition`.',
    props: [],
    example:
      'note {\n  > Conventional current points from $+$ to $-$, the opposite way to the electrons.\n}',
  },
  {
    keyword: 'more',
    family: 'body',
    tier: 'lesson-extras',
    syntax: 'more ["Title"] {\n  > text...\n}',
    doc: 'A folded box the student opens when the main explanation did not land. It stays closed until tapped, and without a title it asks "Didn\'t get it?". Put a second angle on the idea inside (an analogy, a smaller case), not the same words again. Same shape as `definition`.',
    props: [],
    example:
      '> Current is how much charge passes a point each second.\nmore "Picture it as water" {\n  > A wire is a pipe and charge is the water. Current is how many litres pass a point each second, not how fast one drop moves.\n}',
  },
  {
    keyword: 'law',
    family: 'body',
    tier: 'lesson-extras',
    syntax: 'law "Name" {\n  tex: "..."\n  [units: "..."]\n  [> text...]\n}',
    doc: 'A named formula, set on its own line where you write it and collected into the formula sheet of the lesson and of its course. `tex:` is the formula itself with no `$` around it; colour the quantities with `\\textcolor{current}{I}` so they match the prose and the scene. `units:` is one short line under it saying what each symbol is measured in, and `>` lines add a sentence when the formula needs one. Use it once per formula, on the slide where the student has just worked it out, never as an opener.',
    props: [
      { name: 'tex', type: 'str', doc: 'the formula, in TeX, without $ signs' },
      { name: 'units', type: 'str', doc: 'the units of each symbol, as text with $math$' },
    ],
    example:
      'law "Electric current" {\n  tex: "I = \\dfrac{Q}{t}"\n  units: "$I$ in A, $Q$ in C, $t$ in s"\n  > The charge that passes a point each second.\n}',
  },
  {
    keyword: 'worked',
    family: 'body',
    syntax:
      'worked ["Title"] {\n  step "..." [{ why: "...", detail { step "..." } }]\n  step "..."\n  [> text...]\n}',
    doc: 'A worked solution, one line at a time, each with the reason it follows. A `step` is the math itself in TeX with no `$` around it. Lines line up on their first `=` (or `<`, `\\le`, `\\Rightarrow`...), and a step that starts with `=` carries on the line above. `why:` is the reason in plain words, beside the line on a wide screen and under it on a narrow one. Wrap what just changed in `\\new{...}` to colour it, so the eye goes straight there. `detail { step ... }` folds finer steps under a step for whoever needs them, one level deep. The student taps through the steps, and `>` lines after the last step show once every step is out. Use it for the worked example of the example beat, then let them do the next one.',
    props: [
      { name: 'why', type: 'str', doc: 'why this step follows from the one above' },
      { name: 'detail', type: 'str', shows: 'block', doc: 'finer steps folded under this one' },
    ],
    example:
      'worked "Differentiate $f(x) = (3x^2 + 1)^4$" {\n  step "f\'(x) = 4(3x^2 + 1)^3 \\cdot (3x^2 + 1)\'" { why: "Chain rule: the power comes down, the inside stays, times the inside\'s derivative" }\n  step "= 4(3x^2 + 1)^3 \\cdot \\new{6x}" {\n    why: "The inside\'s derivative"\n    detail {\n      step "(3x^2)\' = 6x" { why: "Power rule" }\n      step "(1)\' = 0" { why: "A constant does not change" }\n    }\n  }\n  step "= \\new{24x}(3x^2 + 1)^3" { why: "Tidy up: $4 \\cdot 6 = 24$" }\n}',
  },
  {
    keyword: 'goal',
    family: 'body',
    syntax:
      'goal "Instruction" { when: <condition>, [hints: ["...", "..."]], [showme: {k: v}], [dur: <ms>] }',
    doc: "Gates the slide's Continue until the learner satisfies `when` (a boolean expression over the scene's state, which latches once true). Use it for guided tasks like \"drag the vertex below the axis\". Hints stay hidden until the learner has been stuck for a while, then arrive one at a time, broadest first. Once the last hint is out, `showme` offers a Show me button that animates the scene to the given values, so the goal gets met in front of them and is marked as helped. `dsl verify` checks that the goal starts unmet and that `showme` really meets it. Put `after: goals` inside the slide's exercise to keep the question hidden until every goal is met, so the student explores first and gets asked second.",
    props: [
      { name: 'when', type: 'expr', required: true, doc: 'boolean condition over scene state' },
      { name: 'hint', type: 'str', doc: 'a single nudge shown if the learner is stuck' },
      {
        name: 'hints',
        type: 'str',
        shows: '[string]',
        doc: 'a ladder of nudges, broadest first, one more per tap',
      },
      {
        name: 'showme',
        type: 'str',
        shows: '{ key: value }',
        doc: 'state the Show me button animates to, which must meet the goal; a choice takes one of its options in quotes',
      },
      {
        name: 'dur',
        type: 'num',
        shows: 'ms',
        doc: 'how long the Show me animation takes (default 2000)',
      },
    ],
    example:
      'scene plane {\n  x: [-6, 6]\n  y: [-6, 6]\n  grid\n  axes\n  param r1 = -3 { range: [-6, 6] }\n  param r2 = 2 { range: [-6, 6] }\n  point p1 = (r1, 0) { drag: x -> r1, color: danger }\n  point p2 = (r2, 0) { drag: x -> r2, color: danger }\n}\ngoal "Make both roots negative" {\n  when: r1 < 0 and r2 < 0\n  hints: ["Where does a negative root sit on the axis?", "Drag both red points left of zero."]\n  showme: { r1: -4, r2: -1 }\n}',
  },
];
