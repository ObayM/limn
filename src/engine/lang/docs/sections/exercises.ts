import type { DocSection } from '../types';
import { docEntry, specOf } from '../../spec';

export const exercisesSection: DocSection = {
  id: 'exercises',
  title: 'Exercises',
  description:
    'An exercise is the checkable part of a slide — the thing the learner answers. Every exercise shares four optional lines: `ask "..."` (the prompt), `hint "..."` (repeatable — a hint ladder), `! "..."` (the explanation shown after checking), and `skill: "..."` (the skill it tests).',
  entries: [
    {
      keyword: 'expect',
      tier: 'exercises-advanced',
      syntax: 'expect: <expression>',
      description:
        'A correctness check for the author, not the learner. Goes inside a `numeric` exercise and states, as a formula, *why* the answer is what it is. The compiler works it out and refuses to build if it disagrees with `answer:`. It\'s double-entry bookkeeping for math: writing `answer: 0.8` next to `expect: 4/sqrt(4^2+9)` means a slipped decimal becomes a compile error instead of a wrong answer a student has to argue with. Nothing about it reaches the browser. A chemistry answer can be checked the same way: `unpaired("Fe3+")` is the number of unpaired electrons of a species and `moment("Fe3+")` the magnetic moment \\sqrt{n(n+2)} as a number (5.916 for Fe3+, so give the answer a `tolerance` to match how it is rounded). They take a quoted species and work out when the lesson compiles, so they are refused in a label, a goal or any expression that moves with the scene. Only `numeric` takes it, since it needs one unambiguous value to compare against.',
      props: [
        {
          name: 'expect',
          type: 'expr',
          description: 'closed-form value the answer must match, within tolerance',
          required: true,
        },
      ],
      example:
        'lesson "Chain rule" {\n  slide "Under a root" {\n    id: "under-a-root"\n    numeric {\n      ask "For $h(x) = \\sqrt{x^2+9}$, find $h\'(4)$."\n      answer: 0.8\n      tolerance: 0.001\n      expect: 4/sqrt(4^2+9)\n      ! "$h\'(x) = x/\\sqrt{x^2+9}$, so $h\'(4) = 4/5$."\n    }\n  }\n}',
    },
    {
      keyword: 'reading',
      tier: 'circuit',
      syntax: 'quiz {\n  reading: <expr>\n  * "2 A" { value: 2 }\n  - "3 A" { value: 3 }\n}',
      description:
        "`expect:` for a circuit question, on a `quiz` or `numeric`: a formula over the circuit's readings (`I_R1`, `V_R1`, `P_R1`, `Req`) and params. A quiz option can carry a `value:`. `dsl verify` solves the circuit at its starting state and blocks the lesson (`V_CIRCUIT_VALUE`) if the correct option's value is over 0.5% off, missing, or a wrong option matches too; a numeric needs an `answer` within `tolerance` of it. Needs a `scene circuit`. To ask about the circuit after a change, write `reading: V_V1 at { k: true }`: `dsl verify` then solves it with those params set (a number for a `param`, `true` or `false` for a `bool`, an option in quotes for a `choice`). The student still plays the live scene; `at` only changes what the key is checked against.",
      example:
        'lesson "Series" {\n  slide "Current" {\n    id: "current"\n    scene circuit {\n      x: [-1, 9]\n      y: [-1, 5]\n      battery B = (0, 0) -> (0, 4) { emf: 12 }\n      lamp L = (0, 4) -> (0, 0) { ohm: 6 }\n    }\n    quiz {\n      ask "How much current flows?"\n      reading: I_L\n      * "2 A" { value: 2 }\n      - "3 A" { value: 3 }\n    }\n  }\n}',
    },
    {
      keyword: 'reading at',
      tier: 'circuit',
      syntax: 'numeric {\n  reading: <expr> at { <param>: <value>, ... }\n  answer: ...\n}',
      description:
        'Checks the answer against the circuit with some params overridden, so one live lab can carry a question about what happens after the switch closes or the rheostat moves. An unknown param, or a value of the wrong type, is a compile error.',
      example:
        'lesson "Switch" {\n  slide "After" {\n    id: "after"\n    scene circuit {\n      x: [-1, 9]\n      y: [-1, 5]\n      bool k = false\n      battery B = (0, 0) -> (0, 4) { emf: 12 }\n      switch K = (0, 4) -> (4, 4) { closed: k }\n      wire (4, 4) -> (8, 4)\n      resistor R = (8, 4) -> (8, 0) { ohm: 4 }\n      wire (8, 0) -> (0, 0)\n      toggle k\n    }\n    numeric {\n      ask "How many amps flow once the switch is closed?"\n      reading: I_R at { k: true }\n      answer: 3\n      tolerance: 0.01\n    }\n  }\n}',
    },
    {
      keyword: 'worked ladder',
      syntax:
        'numeric {\n  ask "..."\n  answer: ...\n  worked {\n    step "..."\n    step "..."\n    step "..."\n  }\n}',
      description:
        "The help behind a question's I'm stuck button. A `worked { }` written inside an exercise of any kind is that question's ladder, not a block on the slide, so none of it shows until the student asks, and then one step at a time. Steps read like any `worked` block (`why:`, `detail { }`, `\\new{...}`, closing `>` lines). Step 1 says what the question asks and names the idea, the middle steps do the working, and the last step lands on the answer. Three to six steps, no title, and fixed text, so no `${...}`, and a numeric with `vary` cannot have one. `dsl verify` warns when the last step never reaches the answer and when an earlier step already gives it away. It earns its keep in a bank, which has no detours.",
      example:
        'lesson "Higher derivatives" {\n  slide "Twice at a point" {\n    id: "d2-at-2"\n    numeric {\n      ask "If $y = x^3 - 2x$, find $\\dfrac{d^2y}{dx^2}$ at $x = 2$."\n      answer: 12\n      worked {\n        step "\\dfrac{d^2y}{dx^2} \\text{ at } x = 2" { why: "Differentiate twice, then put in $x = 2$" }\n        step "\\dfrac{dy}{dx} = 3x^2 - 2" { why: "Power rule on each term" }\n        step "\\dfrac{d^2y}{dx^2} = \\new{6x}" { why: "Again, and the $-2$ drops out" }\n        step "= 6 \\cdot 2 = 12" { why: "Put in $x = 2$" }\n      }\n    }\n  }\n}',
    },
    {
      keyword: 'exercise showme',
      tier: 'exercises-advanced',
      syntax: 'quiz {\n  ...\n  hint "..."\n  showme: { k: v }\n  [dur: <ms>]\n}',
      description:
        "A goal's Show me, on an exercise of any kind. Once the last `hint` is out, a Show me button animates the slide's scene to these values (same rules as a goal's `showme`), so it needs a hint and a scene. It moves the picture, it never answers or costs credit.",
      example:
        'scene plane {\n  x: [-3, 3]\n  y: [-3, 3]\n  param a = 1 { range: [-2, 2], step: 0.5 }\n  curve f = a*x^2\n  slider a\n}\nquiz {\n  ask "What does a negative $a$ do?"\n  * "flips the parabola"\n  - "moves it left"\n  hint "Drag $a$ below zero."\n  showme: { a: -2 }\n}',
    },
    docEntry(specOf('quiz')),
    docEntry(specOf('numeric')),
    docEntry(specOf('build')),
    docEntry(specOf('hotspot')),
    docEntry(specOf('sketch')),
    docEntry(specOf('moves')),
    docEntry(specOf('essay')),
    docEntry(specOf('match')),
    docEntry(specOf('order')),
    docEntry(specOf('sort')),
    docEntry(specOf('table')),
    {
      keyword: 'table of words',
      tier: 'exercises-advanced',
      syntax:
        'table {\n  ask "..."\n  header: ["", "col", "col"]\n  bank: ["word", "word", "decoy", ...]\n  row: "label", blank("word"), blank("word")\n  [miss "word" "why"]\n}',
      description:
        'A comparison grid or a paradigm drill: each row starts with its label in quotes, the cells are `blank("...")` words, and the learner fills them from the `bank:` chips. Every word answer goes in the bank once, even when it fills two cells; extra bank words are decoys. `miss \"word\" \"why\"` explains a word put in a cell that is not its own. Given cells can be words too.',
      example:
        'table {\n  ask "Tell engorgement from mastitis."\n  header: ["", "Engorgement", "Mastitis"]\n  bank: ["Day 3-4", "Usually week 2-3", "Both breasts", "One breast, one area", "Up to 37.8 °C", "38.3 °C or more"]\n  row: "When", blank("Day 3-4"), blank("Usually week 2-3")\n  row: "Where", blank("Both breasts"), blank("One breast, one area")\n  row: "Temperature", blank("Up to 37.8 °C"), blank("38.3 °C or more")\n  miss "Both breasts" "Mastitis is one red area, not both breasts."\n  ! "Engorgement is early, in both breasts, with at most a low fever. Mastitis is later, one red area, with a real fever."\n}',
    },
    docEntry(specOf('mark')),
    docEntry(specOf('place')),
  ],
};
