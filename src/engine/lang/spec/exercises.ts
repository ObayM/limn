import type { ConstructSpec } from './types';
import { FLAT } from './types';

export const EXERCISES: readonly ConstructSpec[] = [
  {
    keyword: 'quiz',
    family: 'exercise',
    syntax:
      'quiz {\n  ask "Question?"\n  - "wrong option" { [why: "..."] }\n  * "correct option"\n  [hint "..."]\n  [! "explanation"]\n}',
    doc: 'Multiple choice. Mark the correct option with `*` and wrong options with `-`. Each option may carry a `{ why: "..." }` giving per-option feedback shown when the learner picks it.',
    props: [],
    example:
      'quiz {\n  ask "If a < 0, the parabola..."\n  - "opens upward" { why: "Check the sign — a negative flips it." }\n  * "opens downward"\n  hint "Picture y = -x²."\n  ! "A negative a flips the U so it opens downward."\n}',
  },
  {
    keyword: 'numeric',
    family: 'exercise',
    syntax:
      'numeric {\n  ask "..."\n  answer: <number>\n  [answer: <another accepted value>]\n  [wrong <value> | expr "..." ["why"] [-> "detour-id" [retry]]]\n  [vary <name> in range(a, b) | [v1, v2, ...]]\n  [tolerance: <n> | <n>%]\n  [unit: "..."]\n}',
    doc: 'A free-entry numeric answer. The learner types a number and it counts as correct if it lands within `tolerance` of any listed `answer`. Answers fold from expressions, so `64/3` or `sqrt(2)` are fine. `tolerance` defaults to a tiny epsilon (so type an exact expected value, or widen it for estimates). Write it as a percentage, `tolerance: 2%`, to accept anything within that share of the answer, which is the form that fits a very large or very small answer or one that changes size under `vary`. The student may type scientific notation as `2.5e20`, `2.5×10^20`, `2.5x10^20` or `2.5*10^20`, and an answer that size is shown back the same way. `unit` is shown as a suffix in the input. A `wrong` line names a specific mistake: its `"why"` shows when a student types that value, and `-> "detour-id"` sends them to a scaffold made for that misconception (see `onwrong`). `wrong expr "6 + h"` catches an answer with a letter still in it, typed in any equal form (`h+6`, `(12+2h)/2`). A letter answer is always wrong; one that matches no `wrong expr` gets a note that it still has a variable.\n\n`vary` gives fresh numbers on every attempt. Declare `vary a in range(2, 10)` (or a list of values), write `${a}` in the question, and write `answer:`, `expect:` and `wrong` as expressions in `a`. The compiler works every combination out and refuses to build if `expect:` disagrees with the answer, or a `wrong` value is right, for any of them. Each time a student meets the question the server hands out a new signed seed, and grading uses that seed, so it stays on the server.',
    props: [
      { name: 'answer', type: 'num', doc: 'an accepted value (repeatable)' },
      {
        name: 'tolerance',
        type: 'str',
        shows: 'number | percent',
        doc: 'how far off is still correct (default ~0), or a share of the answer',
      },
      { name: 'unit', type: 'str', doc: 'label shown next to the input' },
      {
        name: 'wrong',
        type: 'str',
        shows: '<value> | expr "<typed form>" ["why"] [-> "slide-id" [retry]]',
        doc: 'a known wrong answer, its feedback, and its own detour (repeatable)',
      },
      {
        name: 'vary',
        type: 'str',
        shows: '<name> in range(a, b) | [values]',
        doc: 'a number that changes on every attempt, usable as ${name} in the text (repeatable)',
      },
    ],
    example:
      'numeric {\n  ask "As $n \\to \\infty$, the area under x² on [0,4]?"\n  answer: 64/3\n  tolerance: 0.05\n  wrong expr "x^3/3" "That\'s the antiderivative. Now put in 4 and 0."\n  hint "The antiderivative of x² is x³/3."\n  ! "x³/3 evaluated from 0 to 4 is 64/3."\n}',
  },
  {
    keyword: 'build',
    family: 'exercise',
    syntax:
      'build {\n  ask "..."\n  bank: ["tok", "tok", ...]\n  answer: ["tok", ...]\n  [answer: ["...alt ordering..."]]\n  [template: "text with ___ blanks"]\n  [slots: <n>]\n  [reusable]\n  [miss "tok" "why"]\n}',
    doc: 'Tap tokens from the bank into slots to assemble an answer. List multiple `answer:` lines to accept equivalent orderings (e.g. commutative forms). Add `reusable` when a token can be placed more than once. Bank tokens and slots render as rich text, so `"$f(a)$"` is a perfectly good token.\n\nWithout `template`, the slots are a bare row and `slots` defaults to the length of the first answer. With `template`, the slots sit inline in the text you write, which turns the same exercise into an expression builder or a fill-in-the-blank sentence. Mark each blank with `___` (three or more underscores). Underscores **inside** a `$...$` span are left alone, so `$x_1$` is safe — which also means a blank cannot go inside a math group like `x^{...}`; make the whole group a bank token instead. When a template is present it decides the slot count, so leave `slots` off.\n\n`miss "tok" "why"` gives a decoy its own feedback: after a wrong check, the why of every decoy the student placed is shown, so each tempting wrong token names its own mistake.',
    props: [
      { name: 'bank', type: 'str', shows: 'string[]', doc: 'the tokens the learner can place' },
      { name: 'answer', type: 'str', shows: 'string[]', doc: 'an accepted sequence (repeatable)' },
      {
        name: 'template',
        type: 'str',
        doc: 'text the slots sit inside; each ___ outside math is a slot',
      },
      {
        name: 'slots',
        type: 'num',
        doc: 'number of slots (defaults to first answer length; unused with a template)',
      },
      { name: 'reusable', type: 'flag', doc: 'allow a token to be used more than once' },
      {
        name: 'miss',
        type: 'str',
        shows: '"tok" "why"',
        doc: 'feedback shown when this decoy was placed (repeatable)',
      },
    ],
    example:
      'build {\n  ask "Complete the power rule."\n  template: "$\\frac{d}{dx}\\left[x^{3}\\right] =$ ___ $\\cdot$ ___"\n  bank: ["3", "2", "$x^{2}$", "$x^{3}$"]\n  answer: ["3", "$x^{2}$"]\n  miss "$x^{3}$" "The power drops by one, so it cannot stay $x^{3}$."\n  hint "Bring the exponent down, then drop it by one."\n  ! "$3x^{2}$ — the 3 comes down and the power drops to 2."\n}',
  },
  {
    keyword: 'hotspot',
    family: 'exercise',
    tier: 'exercises-advanced',
    spaces: FLAT,
    syntax:
      'hotspot {\n  ask "..."\n  target rect (x, y) { w: <n>, h: <n> }\n  [target circle (x, y) { r: <n> }]\n  [target part <object id>]\n  [path: [<part id>, <part id>, ...]]\n  [miss "..."]\n}',
    doc: "Tap the right spot directly on the slide's scene, rather than picking from a list or typing a value. `target` is a rect or circle region in scene (data) coordinates — a tap inside it is correct. `target part <id>` takes the region from an object on the scene instead: the box around the rect objects named `<id>` (a `rect`, or a `ptable` cell, row, column or block such as `t_Fe` or `t_series1`), so the question needs no coordinates. The tapped point is marked on the scene; `miss` is shown instead of the usual explanation when the tap lands outside the target. `path: [a, b, c]` instead asks for parts (ids as `target part` takes) tapped in order; a wrong tap shows `miss` and keeps the taps so far, and it is right when traced with no wrong tap.",
    props: [
      {
        name: 'target',
        type: 'str',
        shows: 'rect | circle | part',
        doc: 'the hit region, in scene coordinates',
      },
      {
        name: 'path',
        type: 'str',
        shows: '[part id, part id, ...]',
        doc: 'two or more parts to tap in order, in place of the target',
      },
      { name: 'miss', type: 'str', doc: 'feedback shown when the tap misses' },
    ],
    example:
      'hotspot {\n  ask "Tap where the parabola crosses y = 4."\n  target circle (2, 4) { r: 0.6 }\n  miss "Try solving x² = 4."\n  ! "x² = 4 at x = 2 (and x = -2, off to the left)."\n}',
  },
  {
    keyword: 'sketch',
    family: 'exercise',
    tier: 'exercises-advanced',
    spaces: FLAT,
    syntax:
      'sketch curve {\n  ask "..."\n  [follows: <expr in x>]\n  [over: [start, end]]\n  [overlay]\n  [near (x, y) ...]\n  [tol: <n>]\n}\nsketch points {\n  ask "..."\n  near (x, y)\n  [near (x, y) ...]\n  [tol: <n>]\n}\nsketch line {\n  ask "..."\n  through (x, y)\n  slope: <n>\n  [tol: <n>]\n  [slopeTol: <n>]\n}',
    doc: "Draw directly on the slide's scene — a freehand curve, a handful of tapped points, or a dragged straight line. `curve` and `points` check against `near` landmark points (the drawn shape must pass within `tol` of each); `curve` is checked as a connected stroke, `points` as independent taps. Give a `curve` a `follows:` function and the whole drawing is graded against it over `over:` (or the span of the `near` points), which is what you want whenever the shape matters and not just a few landmarks. Add `overlay` and, once checked, the real curve draws in over the student's stroke with the gap between them shaded, red where they were off by more than `tol`, so they see exactly where the prediction went wrong. `line` checks the drawn segment's slope against `slope` (within `slopeTol`) and that it passes within `tol` of `through`. Pairs naturally with a `reveal { ... }` block for predict-then-reveal.",
    props: [
      {
        name: 'near',
        type: 'str',
        shows: '(number, number)',
        doc: 'a landmark point (repeatable)',
      },
      {
        name: 'follows',
        type: 'str',
        shows: 'expression in x',
        doc: 'the function the drawn curve has to match (curve mode)',
      },
      {
        name: 'over',
        type: 'str',
        shows: '[number, number]',
        doc: 'the x range follows: is checked on (default: the near points)',
      },
      {
        name: 'overlay',
        type: 'flag',
        doc: 'after checking, draw the follows: curve over the sketch and shade the gap',
      },
      {
        name: 'through',
        type: 'str',
        shows: '(number, number)',
        doc: 'point the line must pass near (line mode)',
      },
      { name: 'slope', type: 'num', required: true, doc: 'expected slope (line mode)' },
      { name: 'tol', type: 'num', doc: 'position tolerance, in scene units' },
      { name: 'slopeTol', type: 'num', doc: 'slope tolerance (line mode, default 0.5)' },
    ],
    example:
      'sketch curve {\n  ask "Draw $y = (x-1)^2 - 3$, vertex and both crossings roughly right."\n  follows: (x-1)^2 - 3\n  near (1, -3)\n  near (1-sqrt(3), 0)\n  near (1+sqrt(3), 0)\n  tol: 0.6\n  hint "Vertex form puts the vertex at (h, k)."\n}',
  },
  {
    keyword: 'moves',
    family: 'exercise',
    tier: 'exercises-advanced',
    syntax:
      'moves {\n  ask "..."\n  from "starting expression"\n  move "what it becomes" {\n    * "the right next move" [{ set: { k: v } }]\n    - "a tempting wrong move" { why: "...", [then: "what happens"], [set: { k: v }] }\n  }\n  [move ...]\n}',
    doc: 'Pick the next move. The student sees an expression and chooses what to do to it; the right choice turns it into the next line, a wrong one shows its `why` and they choose again. It reads like a worked solution the student drives, which is where procedural fluency gets built. Every move needs one `*` right choice and at least one real wrong one, shuffled on screen. The exercise counts as correct only when every move was right first time. As a clinical case or an experiment, a wrong choice\'s `then:` says what happens and `set:` on a choice changes the slide\'s scene (its params, bools, choices). A right choice\'s `set:` stays; a wrong one\'s shows until the next pick, then rolls back.',
    props: [
      { name: 'from', type: 'str', required: true, doc: 'the starting expression' },
      {
        name: 'move',
        type: 'str',
        required: true,
        shows: '"result" { * "right" - "wrong" }',
        doc: 'one step: what the expression becomes, and the choices (repeatable)',
      },
      {
        name: 'then',
        type: 'str',
        doc: 'on a wrong choice, in its braces: what happens, shown until the next pick',
      },
      {
        name: 'set',
        type: 'str',
        shows: '{ k: v, ... }',
        doc: "on a choice, in its braces: scene values it changes (a wrong choice's roll back)",
      },
    ],
    example:
      'scene plane {\n  x: [0, 10]\n  y: [0, 2]\n  axes: false\n  param hr = 118\n  bool firm = false\n  label at (0.5, 1) = "Pulse ${hr}"\n  label at (5, 1) = "Fundus soft" { show: not firm }\n  label at (5, 1) = "Fundus firm" { show: firm }\n}\nmoves {\n  ask "Two hours after birth she soaks a pad in 15 minutes. What do you do?"\n  from "Fundus soft, above the umbilicus."\n  move "The fundus firms, but sits high and to the right." {\n    * "Massage the fundus" { set: { firm: true, hr: 110 } }\n    - "Recheck vitals in 15 minutes" { why: "Waiting lets the bleeding go on.", then: "15 minutes later: pulse 132.", set: { hr: 132 } }\n  }\n  move "Back to the midline. Bleeding slows." {\n    * "Help her empty her bladder" { set: { hr: 100 } }\n    - "Massage harder" { why: "It is firm already. A full bladder pushes it aside." }\n  }\n}',
  },
  {
    keyword: 'essay',
    family: 'exercise',
    tier: 'exercises-advanced',
    syntax:
      'essay {\n  ask "..."\n  > the model answer\n  [> more lines of it ...]\n  [hint "..."]\n  [! "a note shown after the grade"]\n}',
    doc: 'An open question the engine cannot check: explain why, derive, state the law. The student answers on their own, taps to see the model answer written in the `>` lines, then grades themselves got it, part of it or missed it. That grade is the check: there is no Check button, only a full "got it" counts as right, and "part of it" brings the question back sooner in review without counting as a lapse. The model answer is rich text like slide prose, so `$$...$$`, `- ` lists and role tints all work in it. Write it the way a marker wants it: the key point first, short enough to compare against at a glance. Reach for it in a bank for the book\'s written questions; in a lesson, a `quiz` or `numeric` that can actually be checked is nearly always the better step.',
    props: [
      {
        name: '>',
        type: 'str',
        required: true,
        shows: 'prose lines',
        doc: 'the model answer the student compares against (at least one line)',
      },
    ],
    example:
      'essay {\n  ask "Why is an ammeter wired in series with the lamp?"\n  > So the whole current through the lamp passes through the meter too.\n  > Its resistance is tiny, so it leaves that current as it was.\n  hint "What does it have to measure, and where does that flow?"\n}',
  },
  {
    keyword: 'match',
    family: 'exercise',
    tier: 'exercises-advanced',
    syntax:
      'match {\n  ask "..."\n  pair "left" -> "right"\n  [pair "left2" -> "right2" ...]\n  [decoy "extra wrong right"]\n  [miss "left" -> "wrong right" "why" [-> "detour-id" [retry]]]\n  [hint "..."]\n  [! "explanation"]\n}',
    doc: 'Tap-left-then-tap-right pairing. Tap a left item, then tap the right item it belongs with — at least two `pair` lines are required. `decoy` adds extra right-side entries that never pair with anything, making the match harder to guess. The right column is shuffled (seeded off the left texts, so it stays put across re-renders of the same exercise). `miss "left" -> "right" "why"` names one tempting wrong pairing and explains the mistake; it shows after a check that made that pairing. A trailing `-> "detour-id"` sends that pairing to its own detour (see `onwrong`), the first listed if a check makes several.',
    props: [
      {
        name: 'pair',
        type: 'str',
        shows: '"left" -> "right"',
        doc: 'a correct pairing (repeatable, min 2)',
      },
      { name: 'decoy', type: 'str', doc: 'an extra unpaired right-side option (repeatable)' },
      {
        name: 'miss',
        type: 'str',
        shows: '"left" -> "right" "why" [-> "detour-id"]',
        doc: 'feedback for one wrong pairing (repeatable)',
      },
    ],
    example:
      'match {\n  ask "Match each derivative rule to its result."\n  pair "d/dx(x^n)" -> "n·x^(n-1)"\n  pair "d/dx(sin x)" -> "cos x"\n  pair "d/dx(cos x)" -> "-sin x"\n  decoy "n·x^n"\n  miss "d/dx(cos x)" -> "cos x" "That is the derivative of sin. Cos slopes down first, so it is negative."\n  ! "Power rule brings the exponent down and drops it by one."\n}',
  },
  {
    keyword: 'order',
    family: 'exercise',
    tier: 'exercises-advanced',
    syntax:
      'order {\n  ask "..."\n  item "..."\n  [item "..." ...]\n  [decoy "..."]\n  [hint "..."]\n  [! "explanation"]\n}',
    doc: "Put a shuffled list of items back into the right order. The `item` lines are declared in their correct sequence — that's both the answer and the source of the tokens shown (shuffled) to the learner. `decoy` adds extra tokens that don't belong in the sequence at all. Like `build`, but without the operator/operand token styling and without separate `bank:`/`answer:` arrays — there is exactly one correct order.",
    props: [
      { name: 'item', type: 'str', doc: 'a step in the correct sequence (repeatable, min 2)' },
      {
        name: 'decoy',
        type: 'str',
        doc: "an extra token that isn't part of the sequence (repeatable)",
      },
    ],
    example:
      'order {\n  ask "Order these steps of order of operations."\n  item "Parentheses"\n  item "Exponents"\n  item "Multiply / Divide"\n  item "Add / Subtract"\n  ! "PEMDAS, left to right within each tier."\n}',
  },
  {
    keyword: 'sort',
    family: 'exercise',
    tier: 'exercises-advanced',
    syntax:
      'sort {\n  ask "..."\n  bin "Label": ["item", "item", ...]\n  bin "Other label": ["item", ...]\n  [hint "..."]\n  [! "explanation"]\n}',
    doc: 'Drop each item into the bin it belongs to. Declare at least two `bin` groups; every item listed under a bin is shown in a shuffled tray and has to be put back. Reach for this when the lesson is about *telling cases apart* (which rule opens a derivative, which kind of discontinuity a function has), where a multiple choice only ever probes one case at a time. An item may appear in exactly one bin, or the compiler refuses to build, since there would be no single right answer. Items and bin labels render as rich text, so `"$x^2\\sin x$"` is a fine item.',
    props: [
      {
        name: 'bin',
        type: 'str',
        shows: 'string: string[]',
        doc: 'a labelled bin and the items belonging in it (repeatable, min 2)',
      },
    ],
    example:
      'sort {\n  ask "Which rule opens each derivative?"\n  bin "Product rule": ["$x^{2}\\sin x$", "$e^{x}\\ln x$"]\n  bin "Chain rule": ["$(x^{2}+1)^{3}$", "$\\sin(3x)$"]\n  bin "Quotient rule": ["$\\frac{\\sin x}{x}$"]\n  hint "Look at the outermost operation: a product, a composition, or a division?"\n  ! "Read the outermost operation first, and that names the rule you start with."\n}',
  },
  {
    keyword: 'mark',
    family: 'exercise',
    tier: 'exercises-advanced',
    syntax:
      'mark {\n  ask "..."\n  > a passage, with the right words wrapped in [[...]]\n  [> more lines ...]\n  [by: word | line]\n  [miss "<words>" "why" [-> "detour-id" [retry]]]\n  [hint "..."]\n  [! "explanation"]\n}',
    doc: 'The learner taps the words that matter in a passage: the abnormal findings in a case note, the verbs in a sentence, the claim in a source. Write the passage as `>` lines and wrap each right answer in `[[...]]`. Every other word can be tapped too, and the answer is right when the taps are exactly the marked ones. A `[[...]]` group is one tap however many words it holds, punctuation around a word is never part of the tap, and `$...$` math is one word. Mark under half of what can be tapped, or tapping everything nearly wins, and keep the passage to about 120 words. `by: line` makes each `>` line one tap, for "find the wrong line" in a worked solution, a procedure or code: wrap the whole line, `> [[x = 3]]`. `miss "37.2" "why"` explains one tempting wrong tap, shown after a check that tapped it (in `by: line` mode, quote part of the line); `-> "detour-id"` sends it to its own detour. After a check, every tap shows right or wrong and the count of marked words found; Continue never waits on a partial score.',
    props: [
      {
        name: '>',
        type: 'str',
        required: true,
        shows: 'passage lines',
        doc: 'the passage, with the right words in [[...]] (at least one line)',
      },
      { name: 'by', type: 'str', shows: 'word | line', doc: 'what one tap selects (default word)' },
      {
        name: 'miss',
        type: 'str',
        shows: '"words" "why" [-> "detour-id"]',
        doc: 'feedback for one tempting wrong tap (repeatable)',
      },
    ],
    example:
      'mark {\n  ask "Mrs. Salma gave birth 2 hours ago. Tap every finding that needs action now."\n  > BP [[88/50]], pulse [[124]], temperature 37.2 °C.\n  > Fundus [[soft, 2 cm above the umbilicus]], lochia [[soaking a pad in 15 minutes]].\n  > She says she feels [[cold and dizzy]]. She asks for her baby.\n  miss "37.2 °C" "37.2 °C is normal in the first day after birth."\n  hint "Which of these point to blood loss?"\n  ! "Low BP with a fast pulse, a soft high fundus and heavy lochia: postpartum haemorrhage."\n}',
  },
  {
    keyword: 'place',
    family: 'exercise',
    tier: 'exercises-advanced',
    spaces: FLAT,
    syntax:
      'place {\n  ask "..."\n  pin "<name>" -> (x, y)\n  pin "<name>" -> <part id>\n  [decoy "<name>"]\n  [miss "<name>" -> "<another pin\'s name>" "why" [-> "detour-id" [retry]]]\n  [hint "..."]\n  [! "explanation"]\n}',
    doc: "The learner puts names on spots of the slide's scene: labels on a figure, the empty boxes of a `scene flow`, the bars of a `scene timeline`. The slide needs a scene, and the names go on it. Each `pin` is one name and its spot, 2 to 8 of them. A spot is a point in scene coordinates, `(x, y)` (never pixels), or a part of the scene by its id: a flow box (`box b1 = ?` is an empty one, made for this), an arrow (`a_b`), a timeline span or event, a band, a `ptable` cell, a `rect`, a `point` that doesn't move, a `line` or `vector` (its middle), or a group. Keep spots at least a fingertip apart. `decoy` adds a name that belongs nowhere. `miss \"A\" -> \"B\" \"why\"` explains putting the name A on B's spot. The learner taps a name, then its spot (or drags it there); a placed name sits beside its spot, so a finished exercise reads as a labelled figure. After a check every name shows right or wrong and the count right; Continue never waits on a partial score.",
    props: [
      {
        name: 'pin',
        type: 'str',
        required: true,
        shows: '"name" -> (x, y) | <part id>',
        doc: 'a name and its spot (2 to 8)',
      },
      { name: 'decoy', type: 'str', doc: 'a name that belongs on no spot (repeatable)' },
      {
        name: 'miss',
        type: 'str',
        shows: '"name" -> "pin name" "why" [-> "detour-id"]',
        doc: "feedback for one name put on another pin's spot (repeatable)",
      },
    ],
    example:
      'scene flow {\n  box dna = "DNA in the nucleus"\n  box b1 = ?\n  box b2 = ?\n  box chain = "A chain of amino acids"\n  dna -> b1 { label: "transcription" }\n  b1 -> b2 -> chain\n}\nplace {\n  ask "Fill the two empty boxes."\n  pin "mRNA carries a copy out" -> b1\n  pin "A ribosome reads it" -> b2\n  decoy "DNA leaves the nucleus"\n  miss "DNA leaves the nucleus" -> "mRNA carries a copy out" "DNA stays in the nucleus. Only a copy leaves."\n  ! "The copy, mRNA, leaves the nucleus and a ribosome reads it into a chain."\n}',
  },
  {
    keyword: 'reach',
    family: 'exercise',
    tier: 'lesson-extras',
    syntax:
      'reach {\n  ask "..."\n  goal: { <name>: <value>, ... }\n  [miss { <name>: <value>, ... } "why" [-> "detour-id" [retry]]]\n  [hint "..."]\n  [! "explanation"]\n}',
    doc: "The learner moves the slide's scene into a target state and presses Check: it is how a teacher asks a question inside an interactive scene, \"step until every box holds one electron\" or \"drag the peak to where the catalyst puts it\". The slide needs a scene with something to move. `goal` lists the scene's own state names and the value each must hold, all at once. A name is a number `param` or a `bool` (moved by a slider, a stepper, a toggle or a dragged point), or `step`, the 1-based step of the scene's `step \"...\" { ... }` beats. A value is a number, `true` or `false`, or a range `[lo, hi]` (inclusive). A number must lie inside the param's `range` and be one the learner can land on exactly: with `step: s` on the param it is the minimum plus a whole number of steps, and a param with no `step` takes only a range. The goal must not already hold when the scene starts. `miss { ... } \"why\"` (repeatable) shows its why when the checked state matches every entry, with the same value forms and an optional `-> \"detour-id\"`.",
    props: [
      {
        name: 'goal',
        type: 'str',
        required: true,
        shows: '{ name: number | true | false | [lo, hi], ... }',
        doc: 'the scene state to reach, every entry at once',
      },
      {
        name: 'miss',
        type: 'str',
        shows: '{ name: value, ... } "why" [-> "detour-id"]',
        doc: 'feedback shown when the checked state matches every entry (repeatable)',
      },
    ],
    example:
      'scene plane {\n  x: [0, 6]\n  y: [0, 2]\n  param n = 0 { range: [0, 8], step: 1 }\n  bool lit = false\n  label at (1, 1) = "electrons ${n}"\n  stepper n { step: 1 }\n  toggle lit { label: "light" }\n}\nreach {\n  ask "Step until every 3d box holds one electron."\n  goal: { n: 5 }\n  miss { n: 6 } "The sixth one pairs up. Each box takes one first."\n  miss { n: [0, 4] } "Some boxes are still empty."\n  hint "Count the empty boxes."\n  skill: "Fe3+ in boxes"\n}',
  },
  {
    keyword: 'table',
    family: 'exercise',
    tier: 'exercises-advanced',
    syntax:
      'table {\n  ask "..."\n  [header: ["col", "col", ...]]\n  [rows: ["label", "label", ...]]\n  row: <value|"word"|blank(answer)|blank("word")>, ...\n  [row: ...]\n  [bank: ["word", "word", ...]]\n  [miss "word" "why"]\n  [tolerance: <n>]\n}\nvector [ijk]: <value|blank(answer)>, ...   (in place of the rows)\nblank(answer) { wrong <value> ["why"] [-> "detour-id" [retry]] }\nblank("word") { wrong "bank word" ["why"] [-> "detour-id" [retry]] }',
    doc: 'Fill in the blanks of a function table. Each `row:` line lists one value per column — plain numbers are given, `blank(<answer>)` marks a cell the learner fills in (the argument is the expected value, and folds from an expression like any other answer). Every row needs the same number of cells; at least one cell across the whole table must be a `blank(...)`. `tolerance` applies to every blank. Correctness is shown per-blank plus an overall "X / N correct" count — partial credit is surfaced but never blocks Continue, same as every other exercise. One `vector:` line in place of the rows asks for a vector, shown as (□, □, □), or as □ î + □ ĵ + □ k̂ with `vector ijk:`, each component typed and graded like a blank. A blank takes `wrong` lines in braces after it, like a numeric\'s: the why shows when that blank holds that value, and the detour follows `onwrong`, the first blank in reading order winning. A cell can also be words in quotes, given as they are, and `blank(\"word\")` is filled from the `bank:` chips. The bank lists every word answer once, plus any decoys; a word that answers several blanks gets that many chips, and an answer the bank leaves out is added. `miss \"word\" \"why\"` explains that bank word put in a cell that isn\'t its own; a word blank\'s `wrong` lines, in braces right after it, explain one word in that one cell. When every row starts with words and there is no `rows:`, those first cells are the row labels; the header may then give one name per column after the labels, or one more with the corner first (`\"\"` for none).',
    props: [
      { name: 'header', type: 'str', shows: 'string[]', doc: 'column headings (optional)' },
      {
        name: 'rows',
        type: 'str',
        shows: 'string[]',
        doc: 'one label per row, shown at its start, so the ask need not list the order',
      },
      {
        name: 'row',
        type: 'str',
        shows: 'value, value, ...',
        doc: 'one row: numbers, "words", blank(answer) and blank("word") cells (repeatable)',
      },
      {
        name: 'bank',
        type: 'str',
        shows: 'string[]',
        doc: 'the chips word blanks are filled from: every word answer once, and any decoys',
      },
      {
        name: 'miss',
        type: 'str',
        shows: '"word" "why"',
        doc: 'feedback for a bank word put in a cell that is not its own (repeatable)',
      },
      {
        name: 'vector',
        type: 'str',
        shows: '[ijk] value, value, ...',
        doc: 'one vector answer in place of the rows, two or three components with ijk',
      },
      { name: 'tolerance', type: 'num', doc: 'how far off a blank can be (default ~0)' },
    ],
    example:
      'table {\n  ask "Finish $\\vec A \\times \\vec B$: its $\\hat i$ part is $-15$."\n  vector ijk: -15, blank(-7) { wrong 7 "The $\\hat j$ term has a minus outside." }, blank(-9)\n  ! "$-(8 - 1) = -7$ and $-6 - 3 = -9$."\n}',
  },
];
