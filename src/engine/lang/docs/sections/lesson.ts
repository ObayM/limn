import type { DocSection } from '../types';
import { LESSON_ICONS } from '../../icons';

export const lessonSection: DocSection = {
  id: 'lesson',
  title: 'Lessons & Slides',
  description:
    'A Prism file is either a bare `scene { ... }` (one visualization) or a `lesson { ... }` (a full multi-slide lesson). A slide is a *composition*: any prose, any callouts, a scene (or two, as linked views), at most one exercise, and any number of goals. Prose, callouts and the scene show up in the order you write them, then the goals, then the exercise. There is no "text slide" vs "quiz slide"; you just include the parts you need.',
  entries: [
    {
      keyword: 'lesson',
      syntax:
        'lesson "Title" {\n  [course: "..."]\n  [unit: "..."]\n  [difficulty: "Beginner"|"Intermediate"|"Advanced"]\n  [icon: "..."]\n  [summary: "..."]\n  [skills: ["...", "..."]]\n  [requires: ["..."]]\n  [kind: "bank"]\n  slide "..." { ... }\n  ...\n}',
      description:
        'The top-level container. Holds lesson metadata and an ordered list of slides. These properties are the source of truth for how the lesson appears in the catalog: `unit` groups it under a heading on the course page, `difficulty` and `icon` render on its card, and `summary` is the one-line description. `course` tags which track it belongs to; `skills` lists the skill ids it teaches. `requires` lists the hard prerequisite skills: a `beat: check` slide whose exercise tests one of them is skipped for a student who got that skill right recently, so nobody re-proves what they just showed. `kind: \"bank\"` makes a practice bank instead of a lesson: many questions the student works through at their own pace across several sittings. Every slide in a bank is a question with a `skill:`, since mastery is what a bank is for. Consecutive slides with the same `cat:` form a round (aim for about 10 questions), the student gets a stop point after each round, and can jump to any question from a grid. A bank has no detours, so a wrong answer shows the `!` worked solution, which should end with a `[link](lesson:key)` back to the lesson that teaches it. Banks are optional on the course page and never block the next lesson, and a bank counts as finished once every question has an answer. An unknown property here is a compile error, so a typo cannot silently drop your metadata.',
      props: [
        { name: 'course', type: 'string', description: 'track id, e.g. "calculus"' },
        { name: 'unit', type: 'string', description: 'unit heading on the course page' },
        {
          name: 'difficulty',
          type: '"Beginner" | "Intermediate" | "Advanced"',
          description: 'shown on the lesson card',
        },
        {
          name: 'icon',
          type: 'string',
          description: `lesson card icon, one of: ${LESSON_ICONS.join(', ')}`,
        },
        { name: 'summary', type: 'string', description: 'one line describing the lesson' },
        { name: 'skills', type: 'string[]', description: 'skill ids this lesson teaches' },
        {
          name: 'requires',
          type: 'string[]',
          description: 'hard prerequisite skills; recently mastered ones skip their check slides',
        },
        {
          name: 'kind',
          type: '"bank"',
          description:
            'a practice bank: every slide a skill-tagged question, rounds by cat:, no detours',
        },
      ],
      example:
        'lesson "Quadratics" {\n  course: "algebra"\n  unit: "Polynomials"\n  difficulty: "Beginner"\n  icon: "FunctionSquare"\n  summary: "Meet the parabola and its vertex."\n  skills: ["quad-vertex"]\n\n  slide "Meet the parabola" {\n    > A quadratic graphs as a **parabola**.\n  }\n}',
    },
    {
      keyword: 'slide',
      syntax:
        'slide "Title" {\n  [id: "..."]\n  [beat: explore]\n  [cat: "..."]\n  [skill: "..."]\n  > prose...\n  definition|trap|tip|note|more ["..."] { ... }\n  scene ... { ... }\n  <exercise>\n  goal "..." { ... }\n}',
      description:
        'One screen of a lesson. Compose it from prose, callouts, an optional scene, an optional exercise (quiz/build), and optional goals. Prose and callouts written after the scene show below it. `cat` groups slides into sections; `skill` tags the specific skill this slide drills. `beat` says which part of the lesson standard the slide is (hook, explore, trap, name, transfer...), so `dsl verify --standard` can warn about a lesson with no trap, no transfer, or symbols named before anything was explored.',
      props: [
        { name: 'cat', type: 'string', description: 'section/category label' },
        {
          name: 'id',
          type: 'string',
          description:
            'stable id. Required on any slide with an exercise, since the answer, the attempts and the review card are stored under it. Otherwise auto-slugged from the title',
        },
        { name: 'skill', type: 'string', description: 'skill id this slide targets' },
        {
          name: 'hidden',
          type: 'boolean',
          description: 'keep off the main path; only reachable as an onwrong: detour',
        },
        {
          name: 'then',
          type: 'string',
          description: 'on a hidden slide: the next hidden slide of the same detour (up to 3 long)',
        },
        {
          name: 'beat',
          type: 'check | bridge | hook | explore | reveal | trap | name | breaker | example | transfer | detour',
          description: 'the beat this slide plays in the lesson, for the linter',
        },
      ],
      example:
        'slide "Vertex form" {\n  beat: explore\n  cat: "Forms"\n  > Drag the vertex and the curve follows.\n  scene plane {\n    x: [-6, 6]\n    y: [-6, 6]\n    param h = 1 { range: [-4, 4] }\n    param k = -2 { range: [-4, 4] }\n    curve f = (x-h)^2 + k { color: primary }\n    point v = (h, k) { drag: xy -> (h, k), color: accent }\n  }\n}',
    },
    {
      keyword: '>',
      syntax: '> markdown text with $latex$',
      description:
        'A prose line. Everything after `> ` is raw text — **markdown** (`**bold**`, `*italic*`) and `$inline$` / `$$display$$` LaTeX all work. Consecutive prose lines join into one paragraph, and a bare `>` line starts the next. Lines starting `- ` make a bullet list and `1. ` a numbered list (no nesting; indent a line two spaces to continue the item above it). Lines that start and end with `|` make a table: a delimiter line like `|---|--:|` as the second line makes the first a header and sets alignment (`:--` start, `:-:` centre, `--:` end), and a literal pipe in a cell is `\\|` (pipes inside `$...$` are safe). Lists and tables work in prose and callouts, not in quiz options or questions. `[words](lesson:key)` links to another lesson, the way to point a student at a missing prerequisite.',
      example:
        '> The **discriminant** $D = b^2 - 4ac$ tells you how many roots exist:\n> - $D > 0$: two roots\n> - $D = 0$: one root\n>\n> | $D$ | roots |\n> |:-:|--:|\n> | $4$ | $2$ |',
    },
    {
      keyword: 'definition',
      syntax: 'definition ["Title"] {\n  [source: "..."]\n  > text...\n}',
      description:
        'A boxed definition, for wording the student should be able to quote back. It is a slide item like prose, so it sits wherever you write it: above the scene, below it, or between two paragraphs. The title is optional (the box says "Definition" without one) and `source:` says where the wording comes from, like a textbook page. Inside go `>` lines, the same as prose: markdown, `$math$`, lists, tables, colour roles and `${answer(...)}` all work. `trap`, `tip`, `note` and `more` are the same shape with a different job.',
      props: [
        {
          name: 'source',
          type: 'string',
          description: 'where the wording comes from, shown small under the text',
        },
      ],
      example:
        'definition "Electric current" {\n  source: "Physics textbook, p. 14"\n  > The charge that passes a point in a wire **each second**: $I = \\frac{Q}{t}$.\n}',
    },
    {
      keyword: 'trap',
      syntax: 'trap ["Title"] {\n  > text...\n}',
      description:
        'A warning box for the mistake most students make at this exact point. Same shape as `definition`. Put it where the wrong idea would form, not in a list at the end of the lesson.',
      example:
        'trap "Current is not used up" {\n  > The same current flows into a lamp and out of it. What the lamp takes is **energy**, not charge.\n}',
    },
    {
      keyword: 'tip',
      syntax: 'tip ["Title"] {\n  > text...\n}',
      description: 'A shortcut or a way to remember something. Same shape as `definition`.',
      example:
        'tip {\n  > On a current-time graph, the charge that passed is the **area** under the line.\n}',
    },
    {
      keyword: 'note',
      syntax: 'note ["Title"] {\n  > text...\n}',
      description:
        'A quiet aside: a convention, a unit, something worth knowing that is not the main point. Same shape as `definition`.',
      example:
        'note {\n  > Conventional current points from $+$ to $-$, the opposite way to the electrons.\n}',
    },
    {
      keyword: 'more',
      syntax: 'more ["Title"] {\n  > text...\n}',
      description:
        'A folded box the student opens when the main explanation did not land. It stays closed until tapped, and without a title it asks "Didn\'t get it?". Put a second angle on the idea inside (an analogy, a smaller case), not the same words again. Same shape as `definition`.',
      example:
        '> Current is how much charge passes a point each second.\nmore "Picture it as water" {\n  > A wire is a pipe and charge is the water. Current is how many litres pass a point each second, not how fast one drop moves.\n}',
    },
    {
      keyword: 'law',
      syntax: 'law "Name" {\n  tex: "..."\n  [units: "..."]\n  [> text...]\n}',
      description:
        'A named formula, set on its own line where you write it and collected into the formula sheet of the lesson and of its course. `tex:` is the formula itself with no `$` around it; colour the quantities with `\\textcolor{current}{I}` so they match the prose and the scene. `units:` is one short line under it saying what each symbol is measured in, and `>` lines add a sentence when the formula needs one. Use it once per formula, on the slide where the student has just worked it out, never as an opener.',
      props: [
        { name: 'tex', type: 'string', description: 'the formula, in TeX, without $ signs' },
        {
          name: 'units',
          type: 'string',
          description: 'the units of each symbol, as text with $math$',
        },
      ],
      example:
        'law "Electric current" {\n  tex: "I = \\dfrac{Q}{t}"\n  units: "$I$ in A, $Q$ in C, $t$ in s"\n  > The charge that passes a point each second.\n}',
    },
    {
      keyword: 'worked',
      syntax:
        'worked ["Title"] {\n  step "..." [{ why: "...", detail { step "..." } }]\n  step "..."\n  [> text...]\n}',
      description:
        'A worked solution, one line at a time, each with the reason it follows. A `step` is the math itself in TeX with no `$` around it. Lines line up on their first `=` (or `<`, `\\le`, `\\Rightarrow`...), and a step that starts with `=` carries on the line above. `why:` is the reason in plain words, beside the line on a wide screen and under it on a narrow one. Wrap what just changed in `\\new{...}` to colour it, so the eye goes straight there. `detail { step ... }` folds finer steps under a step for whoever needs them, one level deep. The student taps through the steps, and `>` lines after the last step show once every step is out. Use it for the worked example of the example beat, then let them do the next one.',
      props: [
        { name: 'why', type: 'string', description: 'why this step follows from the one above' },
        { name: 'detail', type: 'block', description: 'finer steps folded under this one' },
      ],
      example:
        'worked "Differentiate $f(x) = (3x^2 + 1)^4$" {\n  step "f\'(x) = 4(3x^2 + 1)^3 \\cdot (3x^2 + 1)\'" { why: "Chain rule: the power comes down, the inside stays, times the inside\'s derivative" }\n  step "= 4(3x^2 + 1)^3 \\cdot \\new{6x}" {\n    why: "The inside\'s derivative"\n    detail {\n      step "(3x^2)\' = 6x" { why: "Power rule" }\n      step "(1)\' = 0" { why: "A constant does not change" }\n    }\n  }\n  step "= \\new{24x}(3x^2 + 1)^3" { why: "Tidy up: $4 \\cdot 6 = 24$" }\n}',
    },
    {
      keyword: 'term',
      syntax: 'term key "Word" {\n  > what it means...\n}\n\n> ... [the word]{term:key} ...',
      description:
        "A glossary entry, declared at lesson level beside `role`. It shows nowhere by itself: mark the word in a slide's text as `[word]{term:key}` and the student can tap it to read the meaning, and every term of a course is listed on its glossary page. The key is lowercase latin (`a-z`, digits, `_`) even in an Arabic lesson; the word and its meaning are in the lesson's language. Keep a meaning to a sentence or two in plain words, it cannot point at another term. Mark the word the first time it matters on a slide, not every time. A term can be tapped in prose, callouts and laws, never inside an exercise or a goal.",
      example:
        'lesson "Current" {\n  term drift "Drift velocity" {\n    > The slow average speed at which the free electrons creep along a wire.\n  }\n\n  slide "Slow electrons" {\n    > The lamp lights at once, yet the [drift velocity]{term:drift} of the electrons is under a millimetre a second.\n  }\n}',
    },
    {
      keyword: 'goal',
      syntax:
        'goal "Instruction" { when: <condition>, [hints: ["...", "..."]], [showme: {k: v}], [dur: <ms>] }',
      description:
        "Gates the slide's Continue until the learner satisfies `when` (a boolean expression over the scene's state, which latches once true). Use it for guided tasks like \"drag the vertex below the axis\". Hints stay hidden until the learner has been stuck for a while, then arrive one at a time, broadest first. Once the last hint is out, `showme` offers a Show me button that animates the scene to the given values, so the goal gets met in front of them and is marked as helped. `dsl verify` checks that the goal starts unmet and that `showme` really meets it. Put `after: goals` inside the slide's exercise to keep the question hidden until every goal is met, so the student explores first and gets asked second.",
      props: [
        {
          name: 'when',
          type: 'expr',
          description: 'boolean condition over scene state',
          required: true,
        },
        {
          name: 'hint',
          type: 'string',
          description: 'a single nudge shown if the learner is stuck',
        },
        {
          name: 'hints',
          type: '[string]',
          description: 'a ladder of nudges, broadest first, one more per tap',
        },
        {
          name: 'showme',
          type: '{ key: value }',
          description:
            'state the Show me button animates to, which must meet the goal; a choice takes one of its options in quotes',
        },
        {
          name: 'dur',
          type: 'ms',
          description: 'how long the Show me animation takes (default 2000)',
        },
      ],
      example:
        'scene plane {\n  x: [-6, 6]\n  y: [-6, 6]\n  grid\n  axes\n  param r1 = -3 { range: [-6, 6] }\n  param r2 = 2 { range: [-6, 6] }\n  point p1 = (r1, 0) { drag: x -> r1, color: danger }\n  point p2 = (r2, 0) { drag: x -> r2, color: danger }\n}\ngoal "Make both roots negative" {\n  when: r1 < 0 and r2 < 0\n  hints: ["Where does a negative root sit on the axis?", "Drag both red points left of zero."]\n  showme: { r1: -4, r2: -1 }\n}',
    },
    {
      keyword: 'role',
      syntax: 'role <name> = <colour>\n[words]{name}\n$\\textcolor{name}{x}$\ncolor: name',
      description:
        'Colour roles tie a word in the text to the thing it names in the picture. Declare `role distance = accent` once at the top of the lesson, then use `distance` wherever a colour goes: `color: distance` on a scene object, `[the distance]{distance}` around words in prose, questions and goals, and `\\textcolor{distance}{d}` inside math. Everything playing that role comes out the same colour, so "distance" in the sentence and the distance leg on the graph are visibly the same thing. The colour is one of primary, accent, success, danger, warning or neutral, and about three roles per lesson is plenty. Physics has four roles built in that need no declaration: `current`, `voltage`, `resistance` and `charge`. Each is a colour and a role at once, so `[the current]{current}`, `color: current` and `\\textcolor{current}{I}` work in any lesson and a quantity looks the same everywhere.',
      example:
        'lesson "Speed" {\n  role distance = accent\n  role gap = primary\n\n  slide "Average speed" {\n    > Average speed is the [distance]{distance} covered, $\\textcolor{distance}{d}$, over the [time gap]{gap}, $\\textcolor{gap}{h}$.\n    scene plane {\n      x: [0, 2.2]\n      y: [0, 4.5]\n      grid\n      axes\n      param h = 1 { range: [0.1, 1], step: 0.1 }\n      curve f = x^2 { color: neutral }\n      line run = (1, 1) -> (1 + h, 1) { color: gap, width: 3 }\n      line rise = (1 + h, 1) -> (1 + h, (1 + h)^2) { color: distance, width: 3 }\n      slider h { label: "gap" }\n    }\n    goal "Make the [gap]{gap} smaller than 0.5" { when: h < 0.5 }\n  }\n}',
    },
    {
      keyword: 'answer',
      syntax: '${answer("slide-id")}\n${answer("slide-id", "fallback")}\n${recall("param")}',
      description:
        'Lesson memory. Inside prose, a question or a goal, `${answer("slide-id")}` shows what the student answered on an earlier quiz or numeric slide (the option they picked, or the number they typed), and `${recall("name")}` shows the last value of a `keep` param. This is how a reveal can say "you guessed rounding" and how the naming slide can use the number the student found themselves. The slide has to come earlier in the lesson, which the compiler checks. Before there is an answer the fallback shows, or `?` if you gave none.',
      example:
        'lesson "Speed" {\n  slide "Bet" {\n    id: "bet"\n    quiz {\n      ask "What does a speedometer show at one instant?"\n      * "something real, we need a new idea for it"\n      - "nothing real, it is rounding"\n    }\n  }\n\n  slide "Shrink the gap" {\n    id: "shrink"\n    scene plane {\n      x: [0, 2]\n      y: [0, 4]\n      param h = 1 { range: [0.001, 1], step: 0.001, keep }\n      curve f = x^2\n      slider h { label: "gap" }\n    }\n    goal "Get the gap below 0.01" { when: h < 0.01 }\n  }\n\n  slide "What you found" {\n    id: "what-you-found"\n    > You bet on ${answer("bet", "a guess")}, and you shrank the gap to ${recall("h")}.\n    quiz {\n      ask "Was the bet right?"\n      * "it shows something real"\n      - "it shows nothing"\n    }\n  }\n}',
    },
    {
      keyword: 'live',
      syntax: '> ... ${expression} ...\n> ... [${R} Ω]{drag:R} ...',
      description:
        "Explorable text. In prose, a callout or a law, `${expression}` shows a value read off the slide's scene and follows it as the student moves things: any state (`param`, `bool`, `choice`) and, beside a circuit, its readings (`I_X`, `V_X`, `P_X`, `Req`). It is rounded like a label, so reach for `fixed(x, 2)`, `sig(x, 3)` or `sci(x, 2)` to say how it is written, and it works inside `$...$` and `**bold**`. `[text]{drag:name}` turns the text into a number the student drags sideways (or moves with the arrow keys) to change the param `name`, which needs a `range:`; put `${name}` in the text so it shows what it sets. Use them for the one sentence that states the relation, so the sentence itself stays true while the diagram moves. The slide needs a scene, and neither works inside an exercise or a goal.",
      example:
        'lesson "Ohm" {\n  slide "Twice the resistance" {\n    > A 12 V battery across [${R} Ω]{drag:R} drives $I = ${fixed(I_Rx, 2)}$ A.\n    scene circuit {\n      x: [-1, 9]\n      y: [-1, 5]\n      alt: "a battery across one resistor"\n      param R = 6 { range: [1, 12], step: 1 }\n      battery B = (0, 0) -> (0, 4) { emf: 12 }\n      wire top = (0, 4) -> (8, 4)\n      resistor Rx = (8, 4) -> (8, 0) { ohm: R }\n      wire back = (8, 0) -> (0, 0)\n    }\n  }\n}',
    },
    {
      keyword: 'onwrong',
      syntax:
        'onwrong: "slide-id" [retry]\n- "wrong option" { why: "...", onwrong: "slide-id", retry }\nwrong <value> ["why"] [-> "slide-id" [retry]]\nmiss "left" -> "right" "why" [-> "slide-id" [retry]]\nblank(answer) { wrong <value> ["why"] [-> "slide-id" [retry]] }',
      description:
        'Adaptive branching. Goes inside any exercise: if the learner gets it wrong, they take a detour to the named slide (which must be a `hidden: true` slide in the same lesson) and then come back. A scaffold is an ordinary slide, so it can carry its own prose, scene, and exercise. Add `retry` to return the learner to the original question for another attempt; leave it off to move them forward instead.\n\nDifferent mistakes usually mean different misconceptions, so each can get its own detour: put `onwrong:` on a quiz option, or add a `wrong <value> -> "slide-id"` line to a numeric or a table blank (with an optional `\"why\"` for the mistake). The exercise-level `onwrong:` catches every wrong answer nobody named. Each detour fires at most once per question, so a student who comes back and makes a different mistake still gets the fix for that one, and detours cannot chain. A detour that needs more than one slide (a short bridge for a missing prerequisite) links its hidden slides with `then: "next-id"`, up to three in a row, before sending the learner back.',
      props: [
        {
          name: 'onwrong',
          type: 'string',
          description: 'id of the hidden slide to detour to',
          required: true,
        },
        {
          name: 'retry',
          type: 'flag',
          description: 'send them back to the question afterwards instead of onward',
        },
      ],
      example:
        'lesson "Chain rule" {\n  slide "Differentiate it" {\n    id: "differentiate-it"\n    quiz {\n      ask "What is the derivative of $(3x+1)^2$?"\n      * "$6(3x+1)$"\n      - "$2(3x+1)$" { why: "That drops the inner derivative.", onwrong: "forgot-inner", retry }\n      - "$3x+1$" { why: "The power went missing." }\n      onwrong: "chain-again" retry\n      ! "Outer derivative times inner derivative."\n    }\n  }\n\n  slide "The inner bit" {\n    id: "forgot-inner"\n    hidden: true\n    > The outside is squaring, so its derivative is $2(3x+1)$. But the inside $3x+1$ changes **three times as fast** as $x$, so you multiply by $3$ too.\n    numeric {\n      ask "What is the derivative of the inside, $3x+1$?"\n      answer: 3\n    }\n  }\n\n  slide "Outside, then inside" {\n    id: "chain-again"\n    hidden: true\n    > Differentiate the outside and leave the inside alone, then multiply by the derivative of the inside.\n    numeric {\n      ask "What is the derivative of $(2x)^2$ at $x = 1$?"\n      answer: 8\n      wrong 4 "That is the outside only."\n    }\n  }\n}',
    },
  ],
};
