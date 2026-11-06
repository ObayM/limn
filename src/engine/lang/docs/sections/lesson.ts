import type { DocSection } from '../types';
import { docEntry, specOf } from '../../spec';
import { LESSON_ICONS } from '../../icons';

export const lessonSection: DocSection = {
  id: 'lesson',
  title: 'Lessons & Slides',
  description:
    'A Prism file is either a bare `scene { ... }` (one visualization) or a `lesson { ... }` (a full multi-slide lesson). A slide is a *composition*: any prose, any callouts, a scene (or two, as linked views), at most one exercise, and any number of goals. Prose, callouts and the scene show up in the order you write them, then the goals, then the exercise. There is no "text slide" vs "quiz slide"; you just include the parts you need.',
  entries: [
    docEntry(specOf('lesson')),
    docEntry(specOf('slide')),
    {
      keyword: '>',
      syntax: '> markdown text with $latex$',
      description:
        'A prose line. Everything after `> ` is raw text — **markdown** (`**bold**`, `*italic*`) and `$inline$` / `$$display$$` LaTeX all work. Consecutive prose lines join into one paragraph, and a bare `>` line starts the next. Lines starting `- ` make a bullet list and `1. ` a numbered list (no nesting; indent a line two spaces to continue the item above it). Lines that start and end with `|` make a table: a delimiter line like `|---|--:|` as the second line makes the first a header and sets alignment (`:--` start, `:-:` centre, `--:` end), and a literal pipe in a cell is `\\|` (pipes inside `$...$` are safe). Lists and tables work in prose and callouts, not in quiz options or questions. `[words](lesson:key)` links to another lesson, the way to point a student at a missing prerequisite.',
      example:
        '> The **discriminant** $D = b^2 - 4ac$ tells you how many roots exist:\n> - $D > 0$: two roots\n> - $D = 0$: one root\n>\n> | $D$ | roots |\n> |:-:|--:|\n> | $4$ | $2$ |',
    },
    docEntry(specOf('definition')),
    docEntry(specOf('trap')),
    docEntry(specOf('tip')),
    docEntry(specOf('note')),
    docEntry(specOf('more')),
    docEntry(specOf('law')),
    docEntry(specOf('worked')),
    docEntry(specOf('term')),
    docEntry(specOf('goal')),
    docEntry(specOf('role')),
    {
      keyword: 'answer',
      tier: 'lesson-extras',
      syntax: '${answer("slide-id")}\n${answer("slide-id", "fallback")}\n${recall("param")}',
      description:
        'Lesson memory. Inside prose, a question or a goal, `${answer("slide-id")}` shows what the student answered on an earlier quiz or numeric slide (the option they picked, or the number they typed), and `${recall("name")}` shows the last value of a `keep` param. This is how a reveal can say "you guessed rounding" and how the naming slide can use the number the student found themselves. The slide has to come earlier in the lesson, which the compiler checks. Before there is an answer the fallback shows, or `?` if you gave none.',
      example:
        'lesson "Speed" {\n  slide "Bet" {\n    id: "bet"\n    quiz {\n      ask "What does a speedometer show at one instant?"\n      * "something real, we need a new idea for it"\n      - "nothing real, it is rounding"\n    }\n  }\n\n  slide "Shrink the gap" {\n    id: "shrink"\n    scene plane {\n      x: [0, 2]\n      y: [0, 4]\n      param h = 1 { range: [0.001, 1], step: 0.001, keep }\n      curve f = x^2\n      slider h { label: "gap" }\n    }\n    goal "Get the gap below 0.01" { when: h < 0.01 }\n  }\n\n  slide "What you found" {\n    id: "what-you-found"\n    > You bet on ${answer("bet", "a guess")}, and you shrank the gap to ${recall("h")}.\n    quiz {\n      ask "Was the bet right?"\n      * "it shows something real"\n      - "it shows nothing"\n    }\n  }\n}',
    },
    {
      keyword: 'live',
      tier: 'lesson-extras',
      syntax: '> ... ${expression} ...\n> ... [${R} Ω]{drag:R} ...',
      description:
        "Explorable text. In prose, a callout or a law, `${expression}` shows a value read off the slide's scene and follows it as the student moves things: any state (`param`, `bool`, `choice`) and, beside a circuit, its readings (`I_X`, `V_X`, `P_X`, `Req`). It is rounded like a label, so reach for `fixed(x, 2)`, `sig(x, 3)` or `sci(x, 2)` to say how it is written, and it works inside `$...$` and `**bold**`. `[text]{drag:name}` turns the text into a number the student drags sideways (or moves with the arrow keys) to change the param `name`, which needs a `range:`; put `${name}` in the text so it shows what it sets. Use them for the one sentence that states the relation, so the sentence itself stays true while the diagram moves. The slide needs a scene, and neither works inside an exercise or a goal.",
      example:
        'lesson "Ohm" {\n  slide "Twice the resistance" {\n    > A 12 V battery across [${R} Ω]{drag:R} drives $I = ${fixed(I_Rx, 2)}$ A.\n    scene circuit {\n      x: [-1, 9]\n      y: [-1, 5]\n      alt: "a battery across one resistor"\n      param R = 6 { range: [1, 12], step: 1 }\n      battery B = (0, 0) -> (0, 4) { emf: 12 }\n      wire top = (0, 4) -> (8, 4)\n      resistor Rx = (8, 4) -> (8, 0) { ohm: R }\n      wire back = (8, 0) -> (0, 0)\n    }\n  }\n}',
    },
    {
      keyword: 'V_UNBALANCED',
      tier: 'lesson-extras',
      syntax: '$\\mathrm{2Fe + 3Cl_2 \\rightarrow 2FeCl_3}$',
      description:
        'A written chemical equation is checked for balance. `dsl verify --standard` reads every `$...$` that holds a reaction arrow (`\\rightarrow`, `\\to`, `\\xrightarrow`, `\\rightleftharpoons`) and warns `V_UNBALANCED` with what differs (`Fe: 2 left, 3 right; charge: 0 left, +1 right`). An equation it cannot read is left alone: word equations, `\\text{}` species, unknown letters like `X`, and one species turning into another (`Mn^{2+} \\to Mn^{3+}`). A quiz is checked in its correct option only, so a skeleton shown as a wrong option can stay unbalanced. Put `\\relax` inside an equation to opt it out.',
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
