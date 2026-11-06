export interface DocError {
  code: string;
  title: string;
  explanation: string;
  bad: string;
  good: string;
}

// curated, not exhaustive — the ~10 mistakes new Prism authors (human or AI)
// actually make. `code` is a docs-only mnemonic for linking/citing; it isn't
// threaded onto CompileError itself (message + line/col already identify the
// error precisely — a formal code system would mean touching every throw
// site in the compiler for no reader-facing benefit over this curated list).
export const PRISM_ERRORS: DocError[] = [
  {
    code: 'E_UNKNOWN_ID',
    title: 'Unknown identifier',
    explanation:
      'An expression referenced a name that was never declared as `param`/`bool`/`choice` state (or isn\'t a frame variable like `x`/`t`). Typos get a "did you mean" suggestion.',
    bad: 'param t = 0\ncurve f = t2 { color: primary }',
    good: 'param t = 0\ncurve f = t { color: primary }',
  },
  {
    code: 'E_UNKNOWN_PROP',
    title: 'A property the statement does not have',
    explanation:
      'Controls (`slider`, `toggle`, `stepper`, `picker`, `button`), timeline `step`s and `label`s refuse a property they do not read, with a "did you mean" for typos. These used to be dropped silently, so a misspelt `label:` or a feature that does not exist (`show:` on a slider) compiled and simply did nothing.',
    bad: 'param a = 1 { range: [0, 5] }\nslider a { lable: "speed" }',
    good: 'param a = 1 { range: [0, 5] }\nslider a { label: "speed" }',
  },
  {
    code: 'E_NONE',
    title: '"None" is not a value',
    explanation:
      "Older versions silently turned `None` into `Infinity`, producing baffling off-screen geometry. It's a parse error now — omit the prop instead, or bind it to a real boolean.",
    bad: 'curve f = x^2 { show: None }',
    good: 'bool showF = true\ncurve f = x^2 { show: showF }',
  },
  {
    code: 'E_SMILES',
    title: "A molecule's SMILES does not parse",
    explanation:
      'The message names the problem and the column in the SMILES string, and the caret in the source points at it. Common causes: a branch `(` that is never closed, a ring digit opened and never closed, an atom with more bonds than its valence allows, or an element outside C N O S P F Cl Br I written without square brackets.',
    bad: 'scene plane {\n  x: [-4, 4]\n  y: [-3, 3]\n  aspect: equal\n  molecule m = "CC(C"\n}',
    good: 'scene plane {\n  x: [-4, 4]\n  y: [-3, 3]\n  aspect: equal\n  molecule m = "CC(C)O"\n}',
  },
  {
    code: 'E_MOLECULE_VIEW',
    title: 'A molecule drawn the wrong way for its scene',
    explanation:
      'A molecule has two kinds of drawing. `full`, `condensed` and `skeletal` are flat and need a `scene plane` with `aspect: equal`. `ball` is the 3D ball-and-stick model and needs a `scene space3` (where it is the default, so `view` can be left out). Mixing them is an error that names the scene it needs. In space3 `at` takes three numbers.',
    bad: 'scene space3 {\n  x: [-2, 2]\n  y: [-2, 2]\n  z: [-2, 2]\n  molecule m = "C" { view: skeletal }\n}',
    good: 'scene space3 {\n  x: [-2, 2]\n  y: [-2, 2]\n  z: [-2, 2]\n  molecule m = "C" { view: ball }\n}',
  },
  {
    code: 'E_ORBITALS_SPECIES',
    title: 'An orbitals species that does not exist',
    explanation:
      'The species is an element symbol and an optional charge, `"Fe"`, `"Fe3+"`, `"O2-"`, for the elements H to Kr. An unknown symbol, an element past Kr, a charge of zero, or a positive charge that takes more electrons than the atom has is an error that points at the column in the string.',
    bad: 'scene plane {\n  x: [-4, 4]\n  y: [-3, 3]\n  aspect: equal\n  orbitals m = "H2+"\n}',
    good: 'scene plane {\n  x: [-4, 4]\n  y: [-3, 3]\n  aspect: equal\n  orbitals m = "Li+"\n}',
  },
  {
    code: 'E_ORBITALS_BOXES',
    title: 'A boxes pattern that does not fit its subshell',
    explanation:
      '`boxes` writes one subshell as `name:` and one character per box: `0` empty, `1` an up arrow, `2` a pair, `d` a down arrow. An s subshell has 1 box, a p subshell 3 and a d subshell 5, so `3d:2200` is a box short. Every subshell in `boxes` must also be in `shells` when `shells` is given, and `boxes` cannot be combined with `fill` or `remove`.',
    bad: 'scene plane {\n  x: [-4, 4]\n  y: [-3, 3]\n  aspect: equal\n  orbitals m = "Fe" { boxes: "4s:2 3d:2200" }\n}',
    good: 'scene plane {\n  x: [-4, 4]\n  y: [-3, 3]\n  aspect: equal\n  orbitals m = "Fe" { boxes: "4s:2 3d:22000" }\n}',
  },
  {
    code: 'E_CONFIGURATION_WRONG',
    title: 'A wrong pattern in a configuration exercise that cannot be wrong',
    explanation:
      'A `wrong` line in a `configuration` exercise is a pattern a student might really give, written like `boxes:` on `orbitals` (`3d:11100`, one character per box, `0` empty, `1` up, `2` a pair, `d` down). It is an error when the pattern is the right answer (the compiler works that out from the species), when it is written twice, when its box count does not fit the subshell, or when it names a subshell that is not drawn.',
    bad: 'lesson "L" {\n  slide "Fe3+" {\n    id: "fe3"\n    configuration {\n      ask "Fill the boxes."\n      species: "Fe3+"\n      wrong "4s:0 3d:11111" "Not quite."\n    }\n  }\n}',
    good: 'lesson "L" {\n  slide "Fe3+" {\n    id: "fe3"\n    configuration {\n      ask "Fill the boxes."\n      species: "Fe3+"\n      wrong "4s:2 3d:11100" "The 4s electrons leave first."\n    }\n  }\n}',
  },
  {
    code: 'E_REACTION_ATOMS',
    title: 'A reaction does not balance',
    explanation:
      'A reaction keeps every atom, so each element (hydrogens included, the ones a bracket atom carries too) and the total charge must be the same on both sides of `>>`. The message lists the elements that differ and their counts. Usually a product or a reactant is missing, or a bracket atom has the wrong hydrogen count (`[CH2:1]` has two, `[C:1]` none).',
    bad: 'scene plane {\n  x: [-6, 6]\n  y: [-3, 3]\n  aspect: equal\n  param p = 0 { range: [0, 1] }\n  reaction r = "[CH2:1]=[CH2:2].BrBr>>Br[CH2:1][CH2:2]" { by: p }\n}',
    good: 'scene plane {\n  x: [-6, 6]\n  y: [-3, 3]\n  aspect: equal\n  param p = 0 { range: [0, 1] }\n  reaction r = "[CH2:1]=[CH2:2].BrBr>>Br[CH2:1][CH2:2]Br" { by: p }\n}',
  },
  {
    code: 'E_REACTION_MAP',
    title: 'The atom maps of a reaction do not match up',
    explanation:
      'A number after the colon in a bracket atom says which atom it becomes, so a map is used once on the reactants and once on the products, on atoms of the same element. A map on one side only, a map used twice on a side, and a mapped atom that changes element are all errors. A mapped hydrogen needs a mapped atom to leave or join (`[H:4][Br:5]`). An atom with no map is fine: it fades out among the reactants and in among the products.',
    bad: 'scene plane {\n  x: [-6, 6]\n  y: [-3, 3]\n  aspect: equal\n  param p = 0 { range: [0, 1] }\n  reaction r = "[CH3:1][CH3:2]>>[CH3:1][CH3]" { by: p }\n}',
    good: 'scene plane {\n  x: [-6, 6]\n  y: [-3, 3]\n  aspect: equal\n  param p = 0 { range: [0, 1] }\n  reaction r = "[CH3:1][CH3:2]>>[CH3:1][CH3:2]" { by: p }\n}',
  },
  {
    code: 'E_DOT',
    title: 'Member access ("a.b") is unsupported',
    explanation:
      "Prism is state-centric, not object-centric — there's no `point.x`. Give each coordinate its own state variable instead.",
    bad: 'param p = 0\ncurve f = p.x',
    good: 'param px = 0\ncurve f = px',
  },
  {
    code: 'E_SCENE_DOMAIN',
    title: 'Scene needs an x domain',
    explanation:
      '`x: [min, max]` is required on every scene (and `y:` too, for `plane`). Without it the renderer has no coordinate system to map to pixels.',
    bad: 'scene plane {\n  grid\n  axes\n}',
    good: 'scene plane {\n  x: [-5, 5]\n  y: [-5, 5]\n  grid\n  axes\n}',
  },
  {
    code: 'E_DUPLICATE_EXERCISE',
    title: 'A slide can have at most one exercise',
    explanation:
      'A slide is prose? + scene? + exercise? + goal* — exactly zero or one exercise. Two answerable things on one slide is ambiguous for the Check button. Split into two slides instead.',
    bad: 'lesson "L" {\n  slide "s" {\n    id: "s"\n    quiz {\n      ask "pick one"\n      * "a"\n      - "b"\n    }\n    numeric {\n      ask "and a number?"\n      answer: 1\n    }\n  }\n}',
    good: 'lesson "L" {\n  slide "s1" {\n    id: "s1"\n    quiz {\n      ask "pick one"\n      * "a"\n      - "b"\n    }\n  }\n  slide "s2" {\n    id: "s2"\n    numeric {\n      ask "and a number?"\n      answer: 1\n    }\n  }\n}',
  },
  {
    code: 'E_QUIZ_CORRECT',
    title: 'Quiz needs a correct option',
    explanation: 'Exactly one option must be marked `*` — the rest use `-`.',
    bad: 'quiz {\n  ask "pick one"\n  - "a"\n  - "b"\n}',
    good: 'quiz {\n  ask "pick one"\n  - "a"\n  * "b"\n}',
  },
  {
    code: 'E_UNDEFINED_BIND',
    title: "Control binds to state that doesn't exist",
    explanation:
      'Every `slider`/`toggle`/`stepper`/`picker`/`button` writes to a `param`/`bool`/`choice` declared earlier in the same scene — declare the state first.',
    bad: 'slider t { label: "t" }',
    good: 'param t = 0 { range: [-3, 3] }\nslider t { label: "t" }',
  },
  {
    code: 'E_HOTSPOT_TARGET',
    title: 'Hotspot needs a target',
    explanation:
      'A `hotspot` exercise needs exactly one `target rect (...)` or `target circle (...)`.',
    bad: 'hotspot {\n  ask "tap it"\n}',
    good: 'hotspot {\n  ask "tap it"\n  target circle (0, 0) { r: 1 }\n}',
  },
  {
    code: 'E_TABLE_BLANK',
    title: 'Table needs at least one blank',
    explanation:
      "Every `row:` cell is either a plain given number or a `blank(<answer>)` — at least one cell across the whole table must be a blank, or there's nothing for the learner to fill in.",
    bad: 'table {\n  ask "fill it in"\n  row: 1, 2\n}',
    good: 'table {\n  ask "fill it in"\n  row: 1, blank(2)\n}',
  },
  {
    code: 'E_MATCH_PAIR',
    title: 'Match pair needs both sides',
    explanation:
      'Each `pair` line is `"left" -> "right"` — both the left and right text are required.',
    bad: 'match {\n  ask "match them"\n  pair "a"\n  pair "b" -> "2"\n}',
    good: 'match {\n  ask "match them"\n  pair "a" -> "1"\n  pair "b" -> "2"\n}',
  },
  {
    code: 'E_ONWRONG_TARGET',
    title: 'Detour target must be a hidden slide',
    explanation:
      'An `onwrong:` target has to name a slide in the same lesson that is marked `hidden: true`. Without `hidden`, the scaffold would also appear on the main path, so every learner would see the remediation whether they needed it or not. Unknown ids get a "did you mean" suggestion.',
    bad: 'lesson "L" {\n  slide "Question" {\n    id: "question"\n    numeric {\n      ask "2 + 2?"\n      answer: 4\n      onwrong: "help"\n    }\n  }\n  slide "Help" {\n    id: "help"\n    > count on your fingers\n  }\n}',
    good: 'lesson "L" {\n  slide "Question" {\n    id: "question"\n    numeric {\n      ask "2 + 2?"\n      answer: 4\n      onwrong: "help" retry\n    }\n  }\n  slide "Help" {\n    id: "help"\n    hidden: true\n    > count on your fingers\n  }\n}',
  },
  {
    code: 'E_EXPECT_MISMATCH',
    title: 'expect: disagrees with the answer',
    explanation:
      "`expect:` states the derivation of a numeric answer so the compiler can double-check it. If the two don't agree within the exercise's tolerance, the build fails and names both values. That's the point: it catches a mistyped answer before a learner ever sees it. Fix whichever one is actually wrong.",
    bad: 'numeric {\n  ask "What is 3/8 as a decimal?"\n  answer: 0.385\n  tolerance: 0.0001\n  expect: 3/8\n}',
    good: 'numeric {\n  ask "What is 3/8 as a decimal?"\n  answer: 0.375\n  tolerance: 0.0001\n  expect: 3/8\n}',
  },
  {
    code: 'E_SLIDE_ID_REQUIRED',
    title: 'A non-ascii title needs an explicit id',
    explanation:
      'Slide ids are derived from the title by keeping `[a-z0-9]` and nothing else, so an Arabic (or any non-latin) title leaves nothing to build an id from. The compiler would fall back to a positional `slide-2`, which silently changes the moment you reorder slides, and slide ids are a durable key: saved notes, recorded attempts and every `onwrong:` target point at them. A title mixing Arabic with latin math is worse, because it keeps only the scraps, so two different slides can both end up as `f-x`. Write the id yourself.',
    bad: 'lesson "\u0627\u0644\u0646\u0647\u0627\u064a\u0627\u062a" {\n  slide "\u0627\u0644\u0645\u0634\u062a\u0642\u0629 \u062a\u0642\u064a\u0633 \u0645\u0639\u062f\u0644 \u0627\u0644\u062a\u063a\u064a\u0631" {\n    > \u0646\u0635\n  }\n}',
    good: 'lesson "\u0627\u0644\u0646\u0647\u0627\u064a\u0627\u062a" {\n  slide "\u0627\u0644\u0645\u0634\u062a\u0642\u0629 \u062a\u0642\u064a\u0633 \u0645\u0639\u062f\u0644 \u0627\u0644\u062a\u063a\u064a\u0631" {\n    id: "derivative-intro"\n    > \u0646\u0635\n  }\n}',
  },
  {
    code: 'E_EXERCISE_ID_REQUIRED',
    title: 'A slide with an exercise needs an explicit id',
    explanation:
      'A slide id is a database key. The answer a student gave, every recorded attempt and the spaced review card for that question are all stored under it. An id derived from the title changes the moment someone rewords the title, and the student silently loses their history with that question. So any slide that carries an exercise has to name its id. Slides with no exercise can still leave it out.',
    bad: 'lesson "Adding" {\n  slide "Two and two" {\n    numeric {\n      ask "2 + 2?"\n      answer: 4\n    }\n  }\n}',
    good: 'lesson "Adding" {\n  slide "Two and two" {\n    id: "add-2-2"\n    numeric {\n      ask "2 + 2?"\n      answer: 4\n    }\n  }\n}',
  },
  {
    code: 'E_BANK_DETOUR',
    title: 'A bank has no detours',
    explanation:
      'A `kind: "bank"` lesson lets the student jump between questions from a grid, so there is no single path for a detour to leave and rejoin. A wrong answer in a bank shows the worked solution instead. Put the fix in the `!` and end it with a link to the lesson that teaches the idea.',
    bad: 'lesson "Practice" {\n  kind: "bank"\n  slide "Q1" {\n    id: "q1"\n    cat: "Round 1"\n    numeric {\n      ask "2 + 2?"\n      skill: "add"\n      answer: 4\n      onwrong: "help"\n    }\n  }\n  slide "Help" {\n    id: "help"\n    hidden: true\n    > count on your fingers\n  }\n}',
    good: 'lesson "Practice" {\n  kind: "bank"\n  slide "Q1" {\n    id: "q1"\n    cat: "Round 1"\n    numeric {\n      ask "2 + 2?"\n      skill: "add"\n      answer: 4\n      ! "Two and two make four. [Adding, from the start](lesson:add-1)"\n    }\n  }\n}',
  },
  {
    code: 'E_READING_NO_CIRCUIT',
    title: 'A reading needs a circuit',
    explanation:
      '`reading:` checks a question against the circuit solver, so the slide needs a `scene circuit` to read from. On any other slide there is nothing to solve.',
    bad: 'lesson "L" {\n  slide "Q" {\n    id: "q"\n    quiz {\n      ask "How much current flows?"\n      reading: I_L\n      * "2 A" { value: 2 }\n      - "3 A" { value: 3 }\n    }\n  }\n}',
    good: 'lesson "L" {\n  slide "Q" {\n    id: "q"\n    scene circuit {\n      x: [-1, 9]\n      y: [-1, 5]\n      battery B = (0, 0) -> (0, 4) { emf: 12 }\n      lamp L = (0, 4) -> (0, 0) { ohm: 6 }\n    }\n    quiz {\n      ask "How much current flows?"\n      reading: I_L\n      * "2 A" { value: 2 }\n      - "3 A" { value: 3 }\n    }\n  }\n}',
  },
  {
    code: 'E_NAME_MISMATCH',
    title: "A name exercise's answer disagrees with the structure",
    explanation:
      'The compiler works the IUPAC name out from the `molecule` SMILES, the way `expect:` checks a number, and refuses an `answer:` that folds to something else. The usual cause is the wrong SMILES (a branch in the wrong place) or a name written with the wrong numbering. Delete the `answer:` line to use the worked-out name, or list a different spelling the book allows in `accept:`.',
    bad: 'name {\n  ask "Name this."\n  molecule: "CC(C)CC"\n  answer: "pentane"\n}',
    good: 'name {\n  ask "Name this."\n  molecule: "CC(C)CC"\n  accept: ["isopentane"]\n}',
  },
  {
    code: 'E_NAME_NO_ANSWER',
    title: 'A name exercise needs an answer the compiler cannot work out',
    explanation:
      'The naming code covers chains, rings, halogens, alcohols, acids, esters, ketones and the like in C, H, O, N and the halogens. For a structure outside that (sulfur here) it returns nothing, and the exercise has no answer to check against until you write one.',
    bad: 'name {\n  ask "Name this."\n  molecule: "CS"\n}',
    good: 'name {\n  ask "Name this."\n  molecule: "CS"\n  answer: "methanethiol"\n}',
  },
  {
    code: 'E_NAME_WRONG_IS_RIGHT',
    title: 'A wrong name is also a right one',
    explanation:
      'Names are compared after folding capitals, spaces, hyphens and commas, so `2-Methylbutane` and `2 methyl butane` are the same name. A `wrong` line that folds to the right answer (or to an `accept:`) would mark a correct student wrong.',
    bad: 'name {\n  ask "Name this."\n  molecule: "CC(C)CC"\n  wrong "2 methyl butane" "Close."\n}',
    good: 'name {\n  ask "Name this."\n  molecule: "CC(C)CC"\n  wrong "3-methylbutane" "Number from the end that gives the smaller number."\n}',
  },
  {
    code: 'E_MAGNET_FLOW',
    title: 'A wire through the page needs a direction',
    explanation:
      'In a `scene magnet` a wire with one point is a cross-section of a long wire going through the page, and its field turns clockwise or counter-clockwise depending on whether the current runs into the page or out of it. Say which with `flow: in` or `flow: out` (or the name of a `choice` with those options). A wire with two points lies in the page and runs from the first end to the second, so it takes no `flow:`.',
    bad: 'scene magnet {\n  x: [-6, 6]\n  y: [-4, 4]\n  wire W = (0, 0) { I: 3 }\n}',
    good: 'scene magnet {\n  x: [-6, 6]\n  y: [-4, 4]\n  wire W = (0, 0) { I: 3, flow: out }\n}',
  },
  {
    code: 'E_MAGNET_READING',
    title: 'A field reading names a probe that is not there',
    explanation:
      'A probe `P` gives `B_P`, `Bx_P`, `By_P`, `Bz_P`, and `B_W_P` for the field wire `W` makes at it. A reading for a probe or wire that does not exist (a typo, or a probe never drawn) is an error with the nearest name offered. A reading cannot also be used to place a wire, a field or a probe: it is worked out from them, so use a `param`.',
    bad: 'scene magnet {\n  x: [-6, 6]\n  y: [-4, 4]\n  wire W = (0, 0) { I: 3, flow: out }\n  probe P = (3, 0) { arrow }\n  label at (0, 3) = "B = ${B_Q}"\n}',
    good: 'scene magnet {\n  x: [-6, 6]\n  y: [-4, 4]\n  wire W = (0, 0) { I: 3, flow: out }\n  probe P = (3, 0) { arrow }\n  label at (0, 3) = "B = ${sci(B_P, 2)} T"\n}',
  },
  {
    code: 'E_MAGNET_STACKED',
    title: 'Two wires through the page in the same place',
    explanation:
      'Two cross-sections drawn at the same point would hide each other, and the field of the pair would be one wire with the currents added. Give them different places, or use one wire with the total current. A wire that a `param` moves is allowed to cross another one: the field there is capped, never infinite.',
    bad: 'scene magnet {\n  x: [-6, 6]\n  y: [-4, 4]\n  wire A = (0, 0) { I: 3, flow: out }\n  wire B = (0, 0) { I: 2, flow: in }\n}',
    good: 'scene magnet {\n  x: [-6, 6]\n  y: [-4, 4]\n  wire A = (-2, 0) { I: 3, flow: out }\n  wire B = (2, 0) { I: 2, flow: in }\n}',
  },
];
