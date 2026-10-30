import type { DocSection } from '../types';

export const exercisesSection: DocSection = {
  id: 'exercises',
  title: 'Exercises',
  description:
    'An exercise is the checkable part of a slide — the thing the learner answers. Every exercise shares four optional lines: `ask "..."` (the prompt), `hint "..."` (repeatable — a hint ladder), `! "..."` (the explanation shown after checking), and `skill: "..."` (the skill it tests).',
  entries: [
    {
      keyword: 'expect',
      syntax: 'expect: <expression>',
      description:
        "A correctness check for the author, not the learner. Goes inside a `numeric` exercise and states, as a formula, *why* the answer is what it is. The compiler works it out and refuses to build if it disagrees with `answer:`. It's double-entry bookkeeping for math: writing `answer: 0.8` next to `expect: 4/sqrt(4^2+9)` means a slipped decimal becomes a compile error instead of a wrong answer a student has to argue with. Nothing about it reaches the browser. Only `numeric` takes it, since it needs one unambiguous value to compare against.",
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
      syntax: 'quiz {\n  reading: <expr>\n  * "2 A" { value: 2 }\n  - "3 A" { value: 3 }\n}',
      description:
        "`expect:` for a circuit question, on a `quiz` or `numeric`: a formula over the circuit's readings (`I_R1`, `V_R1`, `P_R1`, `Req`) and params. A quiz option can carry a `value:`. `dsl verify` solves the circuit at its starting state and blocks the lesson (`V_CIRCUIT_VALUE`) if the correct option's value is over 0.5% off, missing, or a wrong option matches too; a numeric needs an `answer` within `tolerance` of it. Needs a `scene circuit`.",
      example:
        'lesson "Series" {\n  slide "Current" {\n    id: "current"\n    scene circuit {\n      x: [-1, 9]\n      y: [-1, 5]\n      battery B = (0, 0) -> (0, 4) { emf: 12 }\n      lamp L = (0, 4) -> (0, 0) { ohm: 6 }\n    }\n    quiz {\n      ask "How much current flows?"\n      reading: I_L\n      * "2 A" { value: 2 }\n      - "3 A" { value: 3 }\n    }\n  }\n}',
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
      syntax: 'quiz {\n  ...\n  hint "..."\n  showme: { k: v }\n  [dur: <ms>]\n}',
      description:
        "A goal's Show me, on an exercise of any kind. Once the last `hint` is out, a Show me button animates the slide's scene to these values (same rules as a goal's `showme`), so it needs a hint and a scene. It moves the picture, it never answers or costs credit.",
      example:
        'scene plane {\n  x: [-3, 3]\n  y: [-3, 3]\n  param a = 1 { range: [-2, 2], step: 0.5 }\n  curve f = a*x^2\n  slider a\n}\nquiz {\n  ask "What does a negative $a$ do?"\n  * "flips the parabola"\n  - "moves it left"\n  hint "Drag $a$ below zero."\n  showme: { a: -2 }\n}',
    },
    {
      keyword: 'quiz',
      syntax:
        'quiz {\n  ask "Question?"\n  - "wrong option" { [why: "..."] }\n  * "correct option"\n  [hint "..."]\n  [! "explanation"]\n}',
      description:
        'Multiple choice. Mark the correct option with `*` and wrong options with `-`. Each option may carry a `{ why: "..." }` giving per-option feedback shown when the learner picks it.',
      example:
        'quiz {\n  ask "If a < 0, the parabola..."\n  - "opens upward" { why: "Check the sign — a negative flips it." }\n  * "opens downward"\n  hint "Picture y = -x²."\n  ! "A negative a flips the U so it opens downward."\n}',
    },
    {
      keyword: 'numeric',
      syntax:
        'numeric {\n  ask "..."\n  answer: <number>\n  [answer: <another accepted value>]\n  [wrong <value> | expr "..." ["why"] [-> "detour-id" [retry]]]\n  [vary <name> in range(a, b) | [v1, v2, ...]]\n  [tolerance: <n> | <n>%]\n  [unit: "..."]\n}',
      description:
        'A free-entry numeric answer. The learner types a number and it counts as correct if it lands within `tolerance` of any listed `answer`. Answers fold from expressions, so `64/3` or `sqrt(2)` are fine. `tolerance` defaults to a tiny epsilon (so type an exact expected value, or widen it for estimates). Write it as a percentage, `tolerance: 2%`, to accept anything within that share of the answer, which is the form that fits a very large or very small answer or one that changes size under `vary`. The student may type scientific notation as `2.5e20`, `2.5×10^20`, `2.5x10^20` or `2.5*10^20`, and an answer that size is shown back the same way. `unit` is shown as a suffix in the input. A `wrong` line names a specific mistake: its `"why"` shows when a student types that value, and `-> "detour-id"` sends them to a scaffold made for that misconception (see `onwrong`). `wrong expr "6 + h"` catches an answer with a letter still in it, typed in any equal form (`h+6`, `(12+2h)/2`). A letter answer is always wrong; one that matches no `wrong expr` gets a note that it still has a variable.\n\n`vary` gives fresh numbers on every attempt. Declare `vary a in range(2, 10)` (or a list of values), write `${a}` in the question, and write `answer:`, `expect:` and `wrong` as expressions in `a`. The compiler works every combination out and refuses to build if `expect:` disagrees with the answer, or a `wrong` value is right, for any of them. Each time a student meets the question the server hands out a new signed seed, and grading uses that seed, so it stays on the server.',
      props: [
        { name: 'answer', type: 'number', description: 'an accepted value (repeatable)' },
        {
          name: 'tolerance',
          type: 'number | percent',
          description: 'how far off is still correct (default ~0), or a share of the answer',
        },
        { name: 'unit', type: 'string', description: 'label shown next to the input' },
        {
          name: 'wrong',
          type: '<value> | expr "<typed form>" ["why"] [-> "slide-id" [retry]]',
          description: 'a known wrong answer, its feedback, and its own detour (repeatable)',
        },
        {
          name: 'vary',
          type: '<name> in range(a, b) | [values]',
          description:
            'a number that changes on every attempt, usable as ${name} in the text (repeatable)',
        },
      ],
      example:
        'numeric {\n  ask "As $n \\to \\infty$, the area under x² on [0,4]?"\n  answer: 64/3\n  tolerance: 0.05\n  wrong expr "x^3/3" "That\'s the antiderivative. Now put in 4 and 0."\n  hint "The antiderivative of x² is x³/3."\n  ! "x³/3 evaluated from 0 to 4 is 64/3."\n}',
    },
    {
      keyword: 'build',
      syntax:
        'build {\n  ask "..."\n  bank: ["tok", "tok", ...]\n  answer: ["tok", ...]\n  [answer: ["...alt ordering..."]]\n  [template: "text with ___ blanks"]\n  [slots: <n>]\n  [reusable]\n  [miss "tok" "why"]\n}',
      description:
        'Tap tokens from the bank into slots to assemble an answer. List multiple `answer:` lines to accept equivalent orderings (e.g. commutative forms). Add `reusable` when a token can be placed more than once. Bank tokens and slots render as rich text, so `"$f(a)$"` is a perfectly good token.\n\nWithout `template`, the slots are a bare row and `slots` defaults to the length of the first answer. With `template`, the slots sit inline in the text you write, which turns the same exercise into an expression builder or a fill-in-the-blank sentence. Mark each blank with `___` (three or more underscores). Underscores **inside** a `$...$` span are left alone, so `$x_1$` is safe — which also means a blank cannot go inside a math group like `x^{...}`; make the whole group a bank token instead. When a template is present it decides the slot count, so leave `slots` off.\n\n`miss "tok" "why"` gives a decoy its own feedback: after a wrong check, the why of every decoy the student placed is shown, so each tempting wrong token names its own mistake.',
      props: [
        { name: 'bank', type: 'string[]', description: 'the tokens the learner can place' },
        { name: 'answer', type: 'string[]', description: 'an accepted sequence (repeatable)' },
        {
          name: 'template',
          type: 'string',
          description: 'text the slots sit inside; each ___ outside math is a slot',
        },
        {
          name: 'slots',
          type: 'number',
          description: 'number of slots (defaults to first answer length; unused with a template)',
        },
        { name: 'reusable', type: 'flag', description: 'allow a token to be used more than once' },
        {
          name: 'miss',
          type: '"tok" "why"',
          description: 'feedback shown when this decoy was placed (repeatable)',
        },
      ],
      example:
        'build {\n  ask "Complete the power rule."\n  template: "$\\frac{d}{dx}\\left[x^{3}\\right] =$ ___ $\\cdot$ ___"\n  bank: ["3", "2", "$x^{2}$", "$x^{3}$"]\n  answer: ["3", "$x^{2}$"]\n  miss "$x^{3}$" "The power drops by one, so it cannot stay $x^{3}$."\n  hint "Bring the exponent down, then drop it by one."\n  ! "$3x^{2}$ — the 3 comes down and the power drops to 2."\n}',
    },
    {
      keyword: 'hotspot',
      syntax:
        'hotspot {\n  ask "..."\n  target rect (x, y) { w: <n>, h: <n> }\n  [target circle (x, y) { r: <n> }]\n  [miss "..."]\n}',
      description:
        "Tap the right spot directly on the slide's scene, rather than picking from a list or typing a value. `target` is a rect or circle region in scene (data) coordinates — a tap inside it is correct. The tapped point is marked on the scene; `miss` is shown instead of the usual explanation when the tap lands outside the target.",
      props: [
        {
          name: 'target',
          type: 'rect | circle',
          description: 'the hit region, in scene coordinates',
          required: true,
        },
        { name: 'miss', type: 'string', description: 'feedback shown when the tap misses' },
      ],
      example:
        'hotspot {\n  ask "Tap where the parabola crosses y = 4."\n  target circle (2, 4) { r: 0.6 }\n  miss "Try solving x² = 4."\n  ! "x² = 4 at x = 2 (and x = -2, off to the left)."\n}',
    },
    {
      keyword: 'sketch',
      syntax:
        'sketch curve {\n  ask "..."\n  [follows: <expr in x>]\n  [over: [start, end]]\n  [overlay]\n  [near (x, y) ...]\n  [tol: <n>]\n}\nsketch points {\n  ask "..."\n  near (x, y)\n  [near (x, y) ...]\n  [tol: <n>]\n}\nsketch line {\n  ask "..."\n  through (x, y)\n  slope: <n>\n  [tol: <n>]\n  [slopeTol: <n>]\n}',
      description:
        "Draw directly on the slide's scene — a freehand curve, a handful of tapped points, or a dragged straight line. `curve` and `points` check against `near` landmark points (the drawn shape must pass within `tol` of each); `curve` is checked as a connected stroke, `points` as independent taps. Give a `curve` a `follows:` function and the whole drawing is graded against it over `over:` (or the span of the `near` points), which is what you want whenever the shape matters and not just a few landmarks. Add `overlay` and, once checked, the real curve draws in over the student's stroke with the gap between them shaded, red where they were off by more than `tol`, so they see exactly where the prediction went wrong. `line` checks the drawn segment's slope against `slope` (within `slopeTol`) and that it passes within `tol` of `through`. Pairs naturally with a `reveal { ... }` block for predict-then-reveal.",
      props: [
        { name: 'near', type: '(number, number)', description: 'a landmark point (repeatable)' },
        {
          name: 'follows',
          type: 'expression in x',
          description: 'the function the drawn curve has to match (curve mode)',
        },
        {
          name: 'over',
          type: '[number, number]',
          description: 'the x range follows: is checked on (default: the near points)',
        },
        {
          name: 'overlay',
          type: 'flag',
          description: 'after checking, draw the follows: curve over the sketch and shade the gap',
        },
        {
          name: 'through',
          type: '(number, number)',
          description: 'point the line must pass near (line mode)',
        },
        {
          name: 'slope',
          type: 'number',
          description: 'expected slope (line mode)',
          required: true,
        },
        { name: 'tol', type: 'number', description: 'position tolerance, in scene units' },
        {
          name: 'slopeTol',
          type: 'number',
          description: 'slope tolerance (line mode, default 0.5)',
        },
      ],
      example:
        'sketch curve {\n  ask "Draw $y = (x-1)^2 - 3$, vertex and both crossings roughly right."\n  follows: (x-1)^2 - 3\n  near (1, -3)\n  near (1-sqrt(3), 0)\n  near (1+sqrt(3), 0)\n  tol: 0.6\n  hint "Vertex form puts the vertex at (h, k)."\n}',
    },
    {
      keyword: 'moves',
      syntax:
        'moves {\n  ask "..."\n  from "starting expression"\n  move "what it becomes" {\n    * "the right next move"\n    - "a tempting wrong move" { why: "..." }\n  }\n  [move ...]\n}',
      description:
        'Pick the next move. The student sees an expression and chooses what to do to it; the right choice turns it into the next line, a wrong one shows its `why` and they choose again. It reads like a worked solution the student drives, which is where procedural fluency gets built. Every move needs one `*` right choice and at least one real wrong one, shuffled on screen. The exercise counts as correct only when every move was right first time.',
      props: [
        { name: 'from', type: 'string', description: 'the starting expression', required: true },
        {
          name: 'move',
          type: '"result" { * "right" - "wrong" }',
          description: 'one step: what the expression becomes, and the choices (repeatable)',
          required: true,
        },
      ],
      example:
        'moves {\n  ask "Solve for $x$."\n  from "$2x + 3 = 11$"\n  move "$2x = 8$" {\n    * "Subtract 3 from both sides"\n    - "Divide both sides by 2" { why: "You can, but then the 3 has to be halved too. Get rid of the + 3 first." }\n    - "Add 3 to both sides" { why: "That makes it $2x + 6$ on the left. Undo the + 3 instead." }\n  }\n  move "$x = 4$" {\n    * "Divide both sides by 2"\n    - "Subtract 2 from both sides" { why: "$2x$ means 2 times $x$, so undo the times." }\n  }\n}',
    },
    {
      keyword: 'essay',
      syntax:
        'essay {\n  ask "..."\n  > the model answer\n  [> more lines of it ...]\n  [hint "..."]\n  [! "a note shown after the grade"]\n}',
      description:
        'An open question the engine cannot check: explain why, derive, state the law. The student answers on their own, taps to see the model answer written in the `>` lines, then grades themselves got it, part of it or missed it. That grade is the check: there is no Check button, only a full "got it" counts as right, and "part of it" brings the question back sooner in review without counting as a lapse. The model answer is rich text like slide prose, so `$$...$$`, `- ` lists and role tints all work in it. Write it the way a marker wants it: the key point first, short enough to compare against at a glance. Reach for it in a bank for the book\'s written questions; in a lesson, a `quiz` or `numeric` that can actually be checked is nearly always the better step.',
      props: [
        {
          name: '>',
          type: 'prose lines',
          description: 'the model answer the student compares against (at least one line)',
          required: true,
        },
      ],
      example:
        'essay {\n  ask "Why is an ammeter wired in series with the lamp?"\n  > So the whole current through the lamp passes through the meter too.\n  > Its resistance is tiny, so it leaves that current as it was.\n  hint "What does it have to measure, and where does that flow?"\n}',
    },
    {
      keyword: 'match',
      syntax:
        'match {\n  ask "..."\n  pair "left" -> "right"\n  [pair "left2" -> "right2" ...]\n  [decoy "extra wrong right"]\n  [miss "left" -> "wrong right" "why" [-> "detour-id" [retry]]]\n  [hint "..."]\n  [! "explanation"]\n}',
      description:
        'Tap-left-then-tap-right pairing. Tap a left item, then tap the right item it belongs with — at least two `pair` lines are required. `decoy` adds extra right-side entries that never pair with anything, making the match harder to guess. The right column is shuffled (seeded off the left texts, so it stays put across re-renders of the same exercise). `miss "left" -> "right" "why"` names one tempting wrong pairing and explains the mistake; it shows after a check that made that pairing. A trailing `-> "detour-id"` sends that pairing to its own detour (see `onwrong`), the first listed if a check makes several.',
      props: [
        {
          name: 'pair',
          type: '"left" -> "right"',
          description: 'a correct pairing (repeatable, min 2)',
        },
        {
          name: 'decoy',
          type: 'string',
          description: 'an extra unpaired right-side option (repeatable)',
        },
        {
          name: 'miss',
          type: '"left" -> "right" "why" [-> "detour-id"]',
          description: 'feedback for one wrong pairing (repeatable)',
        },
      ],
      example:
        'match {\n  ask "Match each derivative rule to its result."\n  pair "d/dx(x^n)" -> "n·x^(n-1)"\n  pair "d/dx(sin x)" -> "cos x"\n  pair "d/dx(cos x)" -> "-sin x"\n  decoy "n·x^n"\n  miss "d/dx(cos x)" -> "cos x" "That is the derivative of sin. Cos slopes down first, so it is negative."\n  ! "Power rule brings the exponent down and drops it by one."\n}',
    },
    {
      keyword: 'order',
      syntax:
        'order {\n  ask "..."\n  item "..."\n  [item "..." ...]\n  [decoy "..."]\n  [hint "..."]\n  [! "explanation"]\n}',
      description:
        "Put a shuffled list of items back into the right order. The `item` lines are declared in their correct sequence — that's both the answer and the source of the tokens shown (shuffled) to the learner. `decoy` adds extra tokens that don't belong in the sequence at all. Like `build`, but without the operator/operand token styling and without separate `bank:`/`answer:` arrays — there is exactly one correct order.",
      props: [
        {
          name: 'item',
          type: 'string',
          description: 'a step in the correct sequence (repeatable, min 2)',
        },
        {
          name: 'decoy',
          type: 'string',
          description: "an extra token that isn't part of the sequence (repeatable)",
        },
      ],
      example:
        'order {\n  ask "Order these steps of order of operations."\n  item "Parentheses"\n  item "Exponents"\n  item "Multiply / Divide"\n  item "Add / Subtract"\n  ! "PEMDAS, left to right within each tier."\n}',
    },
    {
      keyword: 'sort',
      syntax:
        'sort {\n  ask "..."\n  bin "Label": ["item", "item", ...]\n  bin "Other label": ["item", ...]\n  [hint "..."]\n  [! "explanation"]\n}',
      description:
        'Drop each item into the bin it belongs to. Declare at least two `bin` groups; every item listed under a bin is shown in a shuffled tray and has to be put back. Reach for this when the lesson is about *telling cases apart* (which rule opens a derivative, which kind of discontinuity a function has), where a multiple choice only ever probes one case at a time. An item may appear in exactly one bin, or the compiler refuses to build, since there would be no single right answer. Items and bin labels render as rich text, so `"$x^2\\sin x$"` is a fine item.',
      props: [
        {
          name: 'bin',
          type: 'string: string[]',
          description: 'a labelled bin and the items belonging in it (repeatable, min 2)',
        },
      ],
      example:
        'sort {\n  ask "Which rule opens each derivative?"\n  bin "Product rule": ["$x^{2}\\sin x$", "$e^{x}\\ln x$"]\n  bin "Chain rule": ["$(x^{2}+1)^{3}$", "$\\sin(3x)$"]\n  bin "Quotient rule": ["$\\frac{\\sin x}{x}$"]\n  hint "Look at the outermost operation: a product, a composition, or a division?"\n  ! "Read the outermost operation first, and that names the rule you start with."\n}',
    },
    {
      keyword: 'table',
      syntax:
        'table {\n  ask "..."\n  [header: ["col", "col", ...]]\n  [rows: ["label", "label", ...]]\n  row: <value|blank(answer)>, <value|blank(answer)>, ...\n  [row: ...]\n  [tolerance: <n>]\n}\nvector [ijk]: <value|blank(answer)>, ...   (in place of the rows)\nblank(answer) { wrong <value> ["why"] [-> "detour-id" [retry]] }',
      description:
        'Fill in the blanks of a function table. Each `row:` line lists one value per column — plain numbers are given, `blank(<answer>)` marks a cell the learner fills in (the argument is the expected value, and folds from an expression like any other answer). Every row needs the same number of cells; at least one cell across the whole table must be a `blank(...)`. `tolerance` applies to every blank. Correctness is shown per-blank plus an overall "X / N correct" count — partial credit is surfaced but never blocks Continue, same as every other exercise. One `vector:` line in place of the rows asks for a vector, shown as (□, □, □), or as □ î + □ ĵ + □ k̂ with `vector ijk:`, each component typed and graded like a blank. A blank takes `wrong` lines in braces after it, like a numeric\'s: the why shows when that blank holds that value, and the detour follows `onwrong`, the first blank in reading order winning.',
      props: [
        { name: 'header', type: 'string[]', description: 'column headings (optional)' },
        {
          name: 'rows',
          type: 'string[]',
          description: 'one label per row, shown at its start, so the ask need not list the order',
        },
        {
          name: 'row',
          type: 'value, value, ...',
          description: 'one row — mix plain numbers and blank(answer) cells (repeatable)',
        },
        {
          name: 'vector',
          type: '[ijk] value, value, ...',
          description: 'one vector answer in place of the rows, two or three components with ijk',
        },
        {
          name: 'tolerance',
          type: 'number',
          description: 'how far off a blank can be (default ~0)',
        },
      ],
      example:
        'table {\n  ask "Finish $\\vec A \\times \\vec B$: its $\\hat i$ part is $-15$."\n  vector ijk: -15, blank(-7) { wrong 7 "The $\\hat j$ term has a minus outside." }, blank(-9)\n  ! "$-(8 - 1) = -7$ and $-6 - 3 = -9$."\n}',
    },
  ],
};
