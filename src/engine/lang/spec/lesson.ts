import type { ConstructSpec } from './types';

export const LESSON: readonly ConstructSpec[] = [
  {
    keyword: 'lesson',
    family: 'lesson',
    syntax:
      'lesson "Title" {\n  [course: "..."]\n  [unit: "..."]\n  [difficulty: "Beginner"|"Intermediate"|"Advanced"]\n  [icon: "..."]\n  [summary: "..."]\n  [skills: ["...", "..."]]\n  [requires: ["..."]]\n  [kind: "bank"]\n  slide "..." { ... }\n  ...\n}',
    doc: 'The top-level container. Holds lesson metadata and an ordered list of slides. These properties are the source of truth for how the lesson appears in the catalog: `unit` groups it under a heading on the course page, `difficulty` and `icon` render on its card, and `summary` is the one-line description. `course` tags which track it belongs to; `skills` lists the skill ids it teaches. `requires` lists the hard prerequisite skills: a `beat: check` slide whose exercise tests one of them is skipped for a student who got that skill right recently, so nobody re-proves what they just showed. `kind: "bank"` makes a practice bank instead of a lesson: many questions the student works through at their own pace across several sittings. Every slide in a bank is a question with a `skill:`, since mastery is what a bank is for. Consecutive slides with the same `cat:` form a round (aim for about 10 questions), the student gets a stop point after each round, and can jump to any question from a grid. A bank has no detours, so a wrong answer shows the `!` worked solution, which should end with a `[link](lesson:key)` back to the lesson that teaches it. Banks are optional on the course page and never block the next lesson, and a bank counts as finished once every question has an answer. An unknown property here is a compile error, so a typo cannot silently drop your metadata.',
    props: [
      { name: 'course', type: 'str', doc: 'track id, e.g. "calculus"' },
      { name: 'unit', type: 'str', doc: 'unit heading on the course page' },
      {
        name: 'difficulty',
        type: 'str',
        shows: '"Beginner" | "Intermediate" | "Advanced"',
        doc: 'shown on the lesson card',
      },
      {
        name: 'icon',
        type: 'str',
        doc: 'lesson card icon, one of: Atom, Check, ChevronRight, Circle, Dumbbell, FlaskConical, FunctionSquare, LineChart, Link, Lock, Magnet, MapPin, Move, Play, Ruler, Sigma, Star, TestTube, TrendingUp, Triangle, Undo2, Waves, X, Zap',
      },
      { name: 'summary', type: 'str', doc: 'one line describing the lesson' },
      { name: 'skills', type: 'str', shows: 'string[]', doc: 'skill ids this lesson teaches' },
      {
        name: 'requires',
        type: 'str',
        shows: 'string[]',
        doc: 'hard prerequisite skills; recently mastered ones skip their check slides',
      },
      {
        name: 'kind',
        type: 'str',
        shows: '"bank"',
        doc: 'a practice bank: every slide a skill-tagged question, rounds by cat:, no detours',
      },
    ],
    example:
      'lesson "Quadratics" {\n  course: "algebra"\n  unit: "Polynomials"\n  difficulty: "Beginner"\n  icon: "FunctionSquare"\n  summary: "Meet the parabola and its vertex."\n  skills: ["quad-vertex"]\n\n  slide "Meet the parabola" {\n    > A quadratic graphs as a **parabola**.\n  }\n}',
  },
  {
    keyword: 'slide',
    family: 'lesson',
    syntax:
      'slide "Title" {\n  [id: "..."]\n  [beat: explore]\n  [cat: "..."]\n  [skill: "..."]\n  > prose...\n  definition|trap|tip|note|more ["..."] { ... }\n  scene ... { ... }\n  <exercise>\n  goal "..." { ... }\n}',
    doc: 'One screen of a lesson. Compose it from prose, callouts, an optional scene, an optional exercise (quiz/build), and optional goals. Prose and callouts written after the scene show below it. `cat` groups slides into sections; `skill` tags the specific skill this slide drills. `beat` says which part of the lesson standard the slide is (hook, explore, trap, name, transfer...), so `dsl verify --standard` can warn about a lesson with no trap, no transfer, or symbols named before anything was explored.',
    props: [
      { name: 'cat', type: 'str', doc: 'section/category label' },
      {
        name: 'id',
        type: 'str',
        doc: 'stable id. Required on any slide with an exercise, since the answer, the attempts and the review card are stored under it. Otherwise auto-slugged from the title',
      },
      { name: 'skill', type: 'str', doc: 'skill id this slide targets' },
      {
        name: 'hidden',
        type: 'str',
        shows: 'boolean',
        doc: 'keep off the main path; only reachable as an onwrong: detour',
      },
      {
        name: 'then',
        type: 'str',
        doc: 'on a hidden slide: the next hidden slide of the same detour (up to 3 long)',
      },
      {
        name: 'beat',
        type: 'str',
        shows:
          'check | bridge | hook | explore | reveal | trap | name | breaker | example | transfer | detour',
        doc: 'the beat this slide plays in the lesson, for the linter',
      },
    ],
    example:
      'slide "Vertex form" {\n  beat: explore\n  cat: "Forms"\n  > Drag the vertex and the curve follows.\n  scene plane {\n    x: [-6, 6]\n    y: [-6, 6]\n    param h = 1 { range: [-4, 4] }\n    param k = -2 { range: [-4, 4] }\n    curve f = (x-h)^2 + k { color: primary }\n    point v = (h, k) { drag: xy -> (h, k), color: accent }\n  }\n}',
  },
  {
    keyword: 'term',
    family: 'lesson',
    tier: 'lesson-extras',
    syntax: 'term key "Word" {\n  > what it means...\n}\n\n> ... [the word]{term:key} ...',
    doc: "A glossary entry, declared at lesson level beside `role`. It shows nowhere by itself: mark the word in a slide's text as `[word]{term:key}` and the student can tap it to read the meaning, and every term of a course is listed on its glossary page. The key is lowercase latin (`a-z`, digits, `_`) even in an Arabic lesson; the word and its meaning are in the lesson's language. Keep a meaning to a sentence or two in plain words, it cannot point at another term. Mark the word the first time it matters on a slide, not every time. A term can be tapped in prose, callouts, laws and the question of an exercise (`ask`), never in its options, hints or steps and never in a goal.",
    props: [],
    example:
      'lesson "Current" {\n  term drift "Drift velocity" {\n    > The slow average speed at which the free electrons creep along a wire.\n  }\n\n  slide "Slow electrons" {\n    > The lamp lights at once, yet the [drift velocity]{term:drift} of the electrons is under a millimetre a second.\n  }\n}',
  },
  {
    keyword: 'role',
    family: 'lesson',
    tier: 'lesson-extras',
    syntax: 'role <name> = <colour>\n[words]{name}\n$\\textcolor{name}{x}$\ncolor: name',
    doc: 'Colour roles tie a word in the text to the thing it names in the picture. Declare `role distance = accent` once at the top of the lesson, then use `distance` wherever a colour goes: `color: distance` on a scene object, `[the distance]{distance}` around words in prose, questions and goals, and `\\textcolor{distance}{d}` inside math. Everything playing that role comes out the same colour, so "distance" in the sentence and the distance leg on the graph are visibly the same thing. The colour is one of primary, accent, success, danger, warning or neutral, and about three roles per lesson is plenty. Physics has five roles built in that need no declaration: `current`, `voltage`, `resistance`, `charge` and `field` (the magnetic field: its lines and the symbol B). Each is a colour and a role at once, so `[the current]{current}`, `color: current` and `\\textcolor{current}{I}` work in any lesson and a quantity looks the same everywhere.',
    props: [],
    example:
      'lesson "Speed" {\n  role distance = accent\n  role gap = primary\n\n  slide "Average speed" {\n    > Average speed is the [distance]{distance} covered, $\\textcolor{distance}{d}$, over the [time gap]{gap}, $\\textcolor{gap}{h}$.\n    scene plane {\n      x: [0, 2.2]\n      y: [0, 4.5]\n      grid\n      axes\n      param h = 1 { range: [0.1, 1], step: 0.1 }\n      curve f = x^2 { color: neutral }\n      line run = (1, 1) -> (1 + h, 1) { color: gap, width: 3 }\n      line rise = (1 + h, 1) -> (1 + h, (1 + h)^2) { color: distance, width: 3 }\n      slider h { label: "gap" }\n    }\n    goal "Make the [gap]{gap} smaller than 0.5" { when: h < 0.5 }\n  }\n}',
  },
];
