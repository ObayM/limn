import type { ConstructSpec } from './types';
import { OBJECT_COMMON } from './objects';

export const CHEM: readonly ConstructSpec[] = [
  {
    keyword: 'molecule',
    family: 'object',
    spaces: ['plane', 'space3'],
    tier: 'organic',
    syntax:
      'molecule <id> = "<SMILES>" { [at: (x, y)], [view: full | condensed | skeletal | ball], [size: <n>], [labels], [props] }',
    doc: 'Draws a molecule from its SMILES string, the way the book draws it. `full` shows every atom and every hydrogen (methane is a carbon with four bonds), `condensed` writes the hydrogens into the carbons (`CH3`, `CH2`) and draws only the chain, `skeletal` is the zig-zag with a bare line for each carbon. A single ring of benzene gets its circle. The scene must say `aspect: equal`, so the bond angles stay true. `at` is where the middle of the drawing sits (default (0, 0)). `size` is the length of one drawn bond in scene units (default 1; in `full` view a C-C bond is two of them, because the C-H bonds are one). Atom text grows with the scene, so a bigger `size` means bigger letters. A SMILES that does not parse, or an atom with too many bonds, is a compile error that points at the column. The drawing is ordinary objects: `<id>` names the whole molecule in `indicate`, `focus`, `surround` and `morph`, `<id>_C2` is the second carbon (counted in SMILES order, `<id>_O1`, `<id>_Cl1`), `<id>_C1_C2` is the bond between two atoms and `<id>_C1_H2` a bond to a drawn hydrogen. A carbon with no letter in the skeletal view has no object of its own, only its bonds do. A functional group in it is a group too: `<id>_OH` lights every hydroxyl (its O, its H and the bond between them), and the names are `OH`, `COOH`, `CHO`, `ketone`, `ester`, `ether`, `NH2`, `F`, `Cl`, `Br`, `I`, `alkene`, `alkyne` and `benzene` (a group the molecule does not have is an error in `indicate`). Labels read the molecule: `{formula(<id>)}` is its formula in Hill order (C₂H₆O, or C_{2}H_{6}O in a `tex` label) and `{mass(<id>)}` its molar mass in g/mol, both filled in at compile time from a molecule declared above the label. To move or turn a molecule with a param, put it in a `group`.\n\nIn a `scene space3` the same molecule is `view: ball`, the default there: balls and sticks with the real bond lengths and angles, built by the compiler (methane is a tetrahedron with 109.5 degrees between the bonds, ethene is flat with 120, ethyne is a straight line with 180, and a chain of carbons zig-zags). `at` is then `(x, y, z)`, `size` scales the whole model (default 1 is about one angstrom per scene unit, so a scene from -2 to 2 fits a small molecule), and the flag `labels` writes the element letter on each ball. Carbon is dark, hydrogen light, oxygen red, nitrogen blue, the halogens green and orange and purple, and a `color` on the molecule paints every ball one colour. A double bond is two sticks and a triple is three, lying in the plane of the molecule. An aromatic bond is one stick. `view: ball` in a plane scene, and `full`, `condensed` or `skeletal` in a space3 scene, are compile errors. The model is ordinary `ball3` and `segment3` objects, so the camera, `slider` for the spin and `indicate`, `focus` and the groups work as in the flat view. Every atom is named like the flat view (`<id>_C1`, `<id>_H3`, `<id>_C1_H2`, `<id>_C1_C2`) and can stand in for a point in any 3D position: `arc3 a = [m_H1, m_C1, m_H2] { label: "109.5°" }` marks the angle between two bonds, and `segment3` or `label3` take the same names.',
    props: [
      {
        name: 'at',
        type: 'point',
        ir: false,
        doc: 'where the middle of the drawing sits, (x, y) or (x, y, z) in space3 (default the origin)',
      },
      {
        name: 'view',
        type: { enum: ['full', 'condensed', 'skeletal', 'ball'] },
        ir: false,
        doc: 'how it is drawn (default full in a plane scene, ball in space3)',
      },
      {
        name: 'size',
        type: 'num',
        ir: false,
        doc: 'scene units per drawn bond, text scales with it (default 1)',
      },
      {
        name: 'labels',
        type: 'flag',
        ir: false,
        spaces: ['space3'],
        doc: 'write the element letter on each ball',
      },
    ],
    common: OBJECT_COMMON.filter((p) =>
      ['color', 'show', 'width', 'alpha', 'context'].includes(p.name)
    ),
    example:
      'scene plane {\n  x: [-6, 6]\n  y: [-2, 2]\n  aspect: equal\n  molecule alcohol = "CC(C)O" { view: condensed, at: (-3, 0), size: 1.2 }\n  molecule ring = "c1ccccc1" { view: skeletal, at: (3, 0) }\n  label at (-3, -1.6) = "{formula(alcohol)}, M = {mass(alcohol)}" { anchor: middle }\n  step "The OH group makes it an alcohol." { indicate: alcohol_OH }\n  step "Benzene, with its circle." { focus: ring }\n}',
  },
  {
    keyword: 'orbitals',
    family: 'object',
    spaces: ['plane'],
    tier: 'atoms',
    syntax:
      'orbitals <id> = "<species>" { [at: (x, y)], [size: <n>], [shells: "4s 3d"], [boxes: "<pattern>"], [fill: <expr>], [remove: <expr>], [core], [labels], [props] }',
    doc: 'The orbital box diagram the way the book draws it: one square per orbital, an arrow per electron. `<species>` is an element symbol with an optional charge (`"Fe"`, `"Fe3+"`, `"Mn7+"`, `"Cu+"`, `"O2-"`), from H to Kr. The compiler fills the boxes by the aufbau order with the two exceptions in that range, Cr (4s1 3d5) and Cu (4s1 3d10), Hund inside a subshell (a single up arrow in every box from the left, then the pairs from the left), and a cation loses its outermost shell first, so 4s goes before 3d (Fe3+ is 3d5, Cu+ is 3d10, Mn7+ is empty). An unknown symbol, a charge that takes more electrons than there are, or an element past Kr is a compile error at the column. `shells` lists the subshells drawn, left to right in filling order (default `4s 3d` for K to Kr, plus `4p` when it holds electrons, and the outer shell below that, like `2s 2p`); a subshell in `shells` is drawn even when empty. `core` (on by default, `core: false` turns it off) writes the noble gas core before the boxes (`[Ar]`) when the shells under the drawn ones are full, and `labels` (on by default, `labels: false` turns it off) writes each subshell and its count under its boxes (`4s^2`, `3d^6`). `boxes: "4s:2 3d:22000"` draws a pattern you give instead of the ground state, one character per box (`0` empty, `1` an up arrow, `2` a pair, `d` a down arrow), so a lesson can show a Hund violation on purpose; the count must match the subshell (s 1, p 3, d 5). `fill` is how many of the drawn electrons are shown, counted in filling order, and `remove` how many are taken away, in ionization order (the outer shell first, and the last electron to go in a subshell goes first); both take any expression, so a slider, a stepper or a timeline step builds an atom or turns Fe into Fe2+ and Fe3+ one electron at a time. They cannot be used with `boxes`. With either of them the subshell labels count live (`3d^6` becomes `3d^5` as an electron leaves). The common `show: <expr>` reveals or hides the whole diagram. The scene must say `aspect: equal`. `at` is the middle of the drawing (default (0, 0)), `size` the side of one box in scene units (default 1). The drawing is ordinary objects: `<id>` names the whole diagram in `indicate`, `focus`, `surround` and `morph`, `<id>_3d` and `<id>_4s` a subshell, `<id>_3d_1` to `<id>_3d_5` one box (the s box is `<id>_4s_1`), `<id>_unpaired` every box holding a single electron in the species, and `<id>_core` the core. Labels read the species, filled in at compile time from an `orbitals` declared above: `{config(<id>)}` is the configuration in the book\'s form (`[Ar] 4s² 3d⁶`, and `\\mathrm{[Ar],\\ 4s^2,\\ 3d^6}` in a `tex` label), `{unpaired(<id>)}` the number of unpaired electrons and `{moment(<id>)}` the magnetic moment \\sqrt{n(n+2)} in BM to two decimals. They read the whole species, so `shells` does not change them, but with `fill` or `remove` they follow it as it moves (a subshell that reaches no electrons drops out of the configuration, so Mn7+ reads `[Ar]`). With `fill` or `remove` the diagram also names its numbers for the rest of the slide, in prose `${unpaired_<id>}`, `${fixed(moment_<id>, 2)}` and `${n_<id>_3d}` (the electrons in one subshell), and in a `goal` (`when: unpaired_fe == 5`). To check a typed moment, `expect: moment("Fe3+")` on a `numeric` works it out as a number (`unpaired("Fe3+")` is the count).',
    props: [
      {
        name: 'at',
        type: 'pair',
        ir: false,
        doc: 'where the middle of the drawing sits (default (0, 0))',
      },
      {
        name: 'size',
        type: 'num',
        ir: false,
        doc: 'scene units per box side (default 1)',
      },
      {
        name: 'shells',
        type: 'str',
        ir: false,
        doc: 'the subshells drawn, like "4s 3d" (default the valence ones)',
      },
      {
        name: 'boxes',
        type: 'str',
        ir: false,
        doc: 'a pattern instead of the ground state, like "4s:2 3d:22000"',
      },
      {
        name: 'fill',
        type: 'expr',
        ir: false,
        doc: 'how many electrons are drawn, in filling order',
      },
      {
        name: 'remove',
        type: 'expr',
        ir: false,
        doc: 'how many electrons are taken away, in ionization order',
      },
      {
        name: 'core',
        type: 'flag',
        ir: false,
        doc: 'the noble gas core as text before the boxes (default on)',
      },
      {
        name: 'labels',
        type: 'flag',
        ir: false,
        doc: 'the subshell name and count under each group (default on)',
      },
    ],
    common: OBJECT_COMMON.filter((p) => ['color', 'show', 'width', 'context'].includes(p.name)),
    example:
      'scene plane {\n  x: [-5, 5]\n  y: [-3, 3]\n  aspect: equal\n  param lost = 0 { range: [0, 3], step: 1 }\n  orbitals fe = "Fe" { at: (0, 1), remove: lost }\n  orbitals mn = "Mn7+" { at: (0, -1.6), size: 0.8 }\n  slider lost\n  label at (0, -2.6) = "Fe: {config(fe)}, {unpaired(fe)} unpaired, {moment(fe)} BM" { anchor: middle }\n  step "Every 3d box holds one arrow, then the sixth electron pairs up." { indicate: fe_3d }\n  step "Mn7+ has lost all of them, 4s first." { focus: mn }\n}',
  },
  {
    keyword: 'ptable',
    family: 'object',
    spaces: ['plane'],
    tier: 'atoms',
    syntax:
      'ptable <id> { [at: (x, y)], [size: <n>], [rows: [first, last]], [cols: [first, last]], [blocks], [z], [groups], [f], [props] }',
    doc: "The periodic table, or a slice of it, one square per element with its symbol, in a plane scene with `aspect: equal`. A column is a group (1 to 18) and a row a period (1 to 7), laid out as the book draws it: He at the far right of period 1, the d block in the middle (La and Ac sit at group 3 as the first of their series), the f block left out unless `f` is on. `rows: [4, 5]` and `cols: [3, 12]` keep only those periods and groups, inclusive. Say `axes: false` on the scene. A full table is about 20px a cell on a phone, too small to tap, so draw a slice or use a wide scene. `size` is the side of a cell in scene units (default 1, symbols grow with it), `at` the middle of the drawing. `blocks` tints s, p, d and f, `z` writes the atomic number in each cell (slices only), `groups` writes the book's group names above the columns (IA, IIA, IIIB to IIB, IIIA to VIIA, 0, with VIII once over its three columns), and `f` adds the lanthanides and actinides as two rows below, starting under group 3. Parts: `<id>` the whole table, `<id>_Fe` a cell, `<id>_period4` a row, `<id>_group8` a column (`<id>_groupVIII` is 8, 9 and 10), `<id>_d` a block (`_s`, `_p`, `_f`), `<id>_series1` to `_series4` the transition series, `<id>_lanthanides` and `<id>_actinides`. A `hotspot` works on cells: `target part <id>_Fe` (or a row, column, block or series) becomes the rectangle to tap, with no coordinates.",
    props: [
      {
        name: 'at',
        type: 'pair',
        ir: false,
        doc: 'where the middle of the drawing sits (default (0, 0))',
      },
      {
        name: 'size',
        type: 'num',
        ir: false,
        doc: 'scene units per cell side, symbols grow with it (default 1)',
      },
      {
        name: 'rows',
        type: 'list',
        ir: false,
        doc: 'the periods drawn, [first, last] from 1 to 7 (default all)',
      },
      {
        name: 'cols',
        type: 'list',
        ir: false,
        doc: 'the groups drawn, [first, last] from 1 to 18 (default all)',
      },
      { name: 'blocks', type: 'flag', ir: false, doc: 'tint the s, p, d and f blocks' },
      { name: 'z', type: 'flag', ir: false, doc: 'the atomic number in each cell' },
      {
        name: 'groups',
        type: 'flag',
        ir: false,
        doc: 'the group names above the columns, VIII once over three',
      },
      { name: 'f', type: 'flag', ir: false, doc: 'the lanthanides and actinides under the table' },
    ],
    common: OBJECT_COMMON.filter((p) => ['color', 'show', 'width', 'context'].includes(p.name)),
    example:
      'scene plane {\n  x: [-6, 6]\n  y: [-3.6, 3.6]\n  aspect: equal\n  axes: false\n  ptable t { rows: [4, 5], cols: [3, 12], size: 1, blocks, z, groups, at: (0, 0) }\n  step "The first transition series, scandium to zinc." { indicate: t_series1 }\n  step "Iron sits in group VIII, over three columns." { focus: t_Fe }\n  step "Every element under it in group 8 is a lookalike." { indicate: t_group8 }\n}',
  },
  {
    keyword: 'reaction',
    family: 'object',
    spaces: ['plane'],
    tier: 'organic',
    syntax:
      'reaction <id> = "<reactants>>><products>" { by: <expr from 0 to 1>, [at: (x, y)], [size: <n>], [props] }',
    doc: "A reaction drawn as a morph: at `by: 0` the reactants stand side by side, at `by: 1` the products do, and in between every atom is on its way. It is written as a reaction SMILES, reactants and products either side of `>>`, with a number after a colon in a bracket atom saying which atom becomes which (`[CH2:1]=[CH2:2].[Br:3][Br:4]>>[Br:3][CH2:1][CH2:2][Br:4]` is bromine adding across ethene). A mapped atom travels from its place among the reactants to its place among the products. A bond on both sides stays and follows its atoms. A bond only among the reactants fades out over the first half of `by` (a double bond that becomes single fades just its second line, the pi bond), and one only among the products fades in over the second half. An atom with no map fades out (reactants) or in (products), so map everything that should travel. Hydrogens are drawn as in the `full` view of a `molecule` and need no map: a mapped atom keeps its hydrogens, and one hydrogen lost where another is gained (the H of HBr landing on a carbon) is paired by distance and travels. A mapped hydrogen needs a mapped atom to sit on (`[H:4][Br:5]`). The compiler checks the chemistry: every element, hydrogens included, and the charge are conserved, a map is used once on each side, and a mapped atom keeps its element. `by` takes any expression, so a slider, a timeline step or a button drives it. The scene needs `aspect: equal`. The drawing is centred on `at` (default (0, 0)), `size` is the scene length of one bond. The products are laid out from the reactants: every mapped heavy atom stays where it was, an atom or group that joins from another molecule lands on a free 90 degree spot of its new neighbour, and the hydrogens fill the free spots of their atom. That holds for additions, substitutions, esterification and the like, where the skeleton is kept. A reaction that closes or opens a ring, or whose skeleton changes shape, falls back to laying the products out on their own and fitting them to the reactants, so atoms may swing on the way (write each molecule's atoms in the same order on both sides to help). Parts: `<id>_broken` and `<id>_formed` (the bonds that break and form), `<id>_m1` (the atom with map 1 and its bonds), `<id>_C1` (the first carbon among the reactants, the products' new atoms count on from there), `<id>_C1_C2` (a bond), `<id>_H1`. Put an arrow and conditions beside it with a `vector` and a `label`.",
    props: [
      {
        name: 'by',
        type: 'expr',
        required: true,
        ir: false,
        doc: 'how far the reaction has gone, 0 (reactants) to 1 (products)',
      },
      {
        name: 'at',
        type: 'pair',
        ir: false,
        doc: 'where the middle of the drawing sits (default (0, 0))',
      },
      {
        name: 'size',
        type: 'num',
        ir: false,
        doc: 'scene units per drawn bond, text scales with it (default 1)',
      },
    ],
    common: OBJECT_COMMON.filter((p) => ['color', 'show', 'width', 'context'].includes(p.name)),
    example:
      'scene plane {\n  x: [-6, 6]\n  y: [-3, 3]\n  aspect: equal\n  param p = 0 { range: [0, 1] }\n  reaction r = "[CH2:1]=[CH2:2].BrBr>>Br[CH2:1][CH2:2]Br" { by: p, size: 1.1 }\n  slider p\n  step "The pi bond breaks and the Br-Br bond breaks." { indicate: r_broken }\n  step "Two C-Br bonds form." { indicate: r_formed }\n}',
  },
  {
    keyword: 'configuration',
    family: 'exercise',
    tier: 'atoms',
    syntax:
      'configuration {\n  ask "..."\n  species: "<symbol and charge>"\n  [shells: "4s 3d"]\n  [wrong "<pattern>" "why" [-> "detour-id" [retry]]]\n}',
    doc: 'The student fills the orbital boxes of an atom or ion by tapping. A box cycles empty, one up arrow, a pair, empty, so a tap is one step of the picture the book draws. `species` and `shells` mean what they do in the `orbitals` drawing: the compiler works the right answer out from the species (aufbau, Hund, the Cr and Cu exceptions, a cation losing its outer shell first), shows the noble gas core as `[Ar]` before the boxes when the shells under them are full, and checks the boxes against it, so the answer cannot be mistyped. The answer is the pattern exactly the way the book draws it: singles go in from the left and the pairs fill from the left, so a Hund violation (two arrows in one box while another sits empty) is wrong, and so is a pair put in a different box of the same subshell. A subshell that should be empty is drawn and starts empty, so `Mn7+` is right as it stands. `wrong "<pattern>" "why"` names a classic mistake in the same pattern syntax as `boxes:` on `orbitals` (`4s:2 3d:11100` is Fe3+ with the 3d electrons taken before the 4s ones), and a pattern may name only the subshells it changes, the rest are taken from the right answer. Its `"why"` shows when a student gives exactly that pattern, and `-> "detour-id"` sends them to a scaffold made for it (see `onwrong`). A wrong pattern that is the right answer, or is written twice, is a compile error. A box is 44px square, so it is a comfortable tap on a phone. Everything else an exercise takes works: `hint`, `!`, `skill:`, `onwrong:`, a `worked` ladder.',
    props: [
      {
        name: 'species',
        type: 'str',
        required: true,
        doc: 'the element symbol and charge, like "Fe3+" (H to Kr)',
      },
      {
        name: 'shells',
        type: 'str',
        doc: 'the subshells to fill, like "4s 3d" (default the valence ones)',
      },
    ],
    example:
      'configuration {\n  ask "Fill the boxes for $\\mathrm{Fe^{3+}}$."\n  species: "Fe3+"\n  shells: "4s 3d"\n  wrong "4s:2 3d:11100" "Iron loses its 4s electrons first, then the 3d ones."\n  wrong "4s:0 3d:22100" "Put one arrow in every box before you pair any."\n  hint "Count the electrons left after the three that go."\n  worked {\n    step "\\mathrm{Fe}: 26 \\text{ electrons}, \\mathrm{Fe^{3+}}: 23" { why: "Three fewer than the atom" }\n    step "\\mathrm{Fe} = [Ar]\\,4s^2\\,3d^6" { why: "The atom, 4s before 3d" }\n    step "4s^2 \\to 4s^0,\\ 3d^6 \\to 3d^5" { why: "The 4s electrons leave first, then one from the 3d" }\n    step "\\mathrm{Fe^{3+}} = [Ar]\\,3d^5" { why: "Five arrows, one in each 3d box" }\n  }\n}',
  },
  {
    keyword: 'name',
    family: 'exercise',
    tier: 'organic',
    syntax:
      'name {\n  ask "..."\n  molecule: "<SMILES>"\n  [view: full | condensed | skeletal]\n  [lang: en | ar]\n  [answer: "<name>"]\n  [accept: ["<other name>", ...]]\n  [wrong "<name>" "why" [-> "detour-id" [retry]]]\n}',
    doc: 'The student sees the structure drawn from `molecule` and types its IUPAC name. The right answer is worked out from the SMILES by the compiler (the same code that names every molecule), so it cannot be mistyped, and a name the compiler cannot work out (a rare group or a strange skeleton) needs `answer: "..."`. An `answer:` for a molecule the compiler can name must agree with it, or the build fails. Typed names are compared after folding spelling that does not matter: capitals, spaces, hyphens and commas (`2,2-dimethylbutane` = `2 2 dimethyl butane`), Arabic-Indic digits and the hamza and ya variants of Arabic letters, and `حمض` with or without `ال`. `accept` lists extra names to count (a trivial name the book also allows). `lang` picks the language of the name, and defaults to Arabic when the `ask` is written in Arabic, else English; the field then types right to left. The structure always draws left to right. `wrong "<name>"` names a classic mistake (not the longest chain, numbering from the wrong end): its `"why"` shows when a student types that name, and `-> "detour-id"` sends them to a scaffold made for it (see `onwrong`). A wrong name that folds to a right one is a compile error. Everything else an exercise takes works: `hint`, `!`, `skill:`, `onwrong:`, a `worked` ladder.',
    props: [
      { name: 'molecule', type: 'str', required: true, doc: 'the SMILES of the structure shown' },
      {
        name: 'view',
        type: { enum: ['full', 'condensed', 'skeletal'] },
        doc: 'how it is drawn (default condensed)',
      },
      {
        name: 'lang',
        type: { enum: ['en', 'ar'] },
        doc: 'the language of the name (default from the ask)',
      },
      {
        name: 'answer',
        type: 'str',
        doc: 'the name, only for a molecule the compiler cannot name',
      },
      {
        name: 'accept',
        type: 'str',
        shows: 'string[]',
        doc: 'extra names that count (repeatable)',
      },
      {
        name: 'wrong',
        type: 'str',
        shows: '"<name>" "why" [-> "slide-id" [retry]]',
        doc: 'a known wrong name, its feedback and its own detour (repeatable)',
      },
    ],
    example:
      'name {\n  ask "Name this alkane."\n  molecule: "CC(C)CC"\n  wrong "isopentane" "That is a trivial name. The book wants the systematic one: find the longest chain and number it."\n  wrong "3-methylbutane" "Number from the end that gives the branch the smaller number."\n  hint "The longest chain has four carbons."\n}',
  },
  {
    keyword: 'tube',
    family: 'object',
    spaces: ['plane'],
    tier: 'atoms',
    syntax:
      'tube <id> = (x, y) { [size: <n>], [liquid: <colour>], [level: <expr>], [turn: <colour>], [mix: <expr>], [solid: <colour>], [amount: <expr>], [settled: <expr>], [bubbles: <expr>], [vapour: <colour>], [fumes: <expr>], [ring: <colour>], [ringed: <expr>], [heat: <expr>], [strip: <colour>], [stripTurn: <colour>], [stripMix: <expr>], [to: <tube>], [dropper: <expr>], [label: "..."], [under: "..."], [props] }',
    doc: 'A test tube for what the book has you observe: add this reagent, see that. It needs `aspect: equal` and `axes: false` on a `scene plane`. `(x, y)` is the middle of the bottom of the tube, `size` its height in scene units (default 4), and a rack of three or four tubes fits a scene 10 units wide. Every number and every bool is an expression, so a `button`, a `toggle` or a `stepper` drives the change and the student presses "add" and watches it happen: `mix`, `amount`, `fumes` and `stripMix` fade over under half a second, and nothing moves on its own otherwise. `liquid` fills the tube to `level` (0 to 1, default 0.6) and `turn` is the colour it changes to as `mix` goes from 0 to 1. `solid` is a precipitate: `amount` says how much (default 1), cloudy through the liquid while `settled` is off (the default) and a layer at the bottom once it is on. `bubbles` is effervescence, `vapour` is a coloured gas above the liquid that `fumes` (0 to 1, default 1) fades in, `ring` is a band at the middle of the liquid that `ringed` (default on) shows, `heat` is a small flame under the tube, `strip` is a paper strip hanging in the mouth that changes to `stripTurn` as `stripMix` goes from 0 to 1, `to` bends a delivery tube from this tube\'s stopper down into another tube (declared above or below), and `dropper` shows a dropper over the mouth with a drop that falls when it turns true. `label` is the text above (the reagent) and `under` the text below (what it is): plain text, or one `$...$` formula such as `"$\\mathrm{AgNO_3}$"`. A colour is one of what you can see: colourless, white, milky, paleyellow, yellow, orange, green, palegreen, yellowbrown, reddishbrown, brown, black, violet, purple, blue, pink. Anything else is a compile error with the nearest name. `indicate`, `focus`, `surround` and `hotspot target part` take `T` (the whole tube) or `T_liquid`, `T_solid`, `T_vapour`, `T_ring`, `T_strip` for the parts the tube has.',
    props: [
      {
        name: 'size',
        type: 'num',
        ir: false,
        doc: 'the height of the tube in scene units (default 4)',
      },
      {
        name: 'liquid',
        type: 'color',
        ir: false,
        doc: 'the colour of what is in the tube (default empty)',
      },
      {
        name: 'level',
        type: 'expr',
        ir: false,
        doc: 'how full, 0 to 1 (default 0.6)',
      },
      {
        name: 'turn',
        type: 'color',
        ir: false,
        doc: 'the colour the liquid changes to, needs mix',
      },
      {
        name: 'mix',
        type: 'expr',
        ir: false,
        doc: '0 keeps the liquid colour, 1 is the turn colour',
      },
      {
        name: 'solid',
        type: 'color',
        ir: false,
        doc: 'the colour of a precipitate',
      },
      {
        name: 'amount',
        type: 'expr',
        ir: false,
        doc: 'how much precipitate, 0 to 1 (default 1)',
      },
      {
        name: 'settled',
        type: 'flag',
        ir: false,
        doc: 'on: the precipitate lies at the bottom, off: it clouds the liquid',
      },
      {
        name: 'bubbles',
        type: 'flag',
        ir: false,
        doc: 'on while the tube effervesces',
      },
      {
        name: 'vapour',
        type: 'color',
        ir: false,
        doc: 'the colour of a gas above the liquid',
      },
      {
        name: 'fumes',
        type: 'expr',
        ir: false,
        doc: 'how much of the gas, 0 to 1 (default 1)',
      },
      {
        name: 'ring',
        type: 'color',
        ir: false,
        doc: 'the colour of a band at the middle of the liquid',
      },
      {
        name: 'ringed',
        type: 'flag',
        ir: false,
        doc: 'whether the band shows (default on)',
      },
      {
        name: 'heat',
        type: 'flag',
        ir: false,
        doc: 'on: a small flame under the tube',
      },
      {
        name: 'strip',
        type: 'color',
        ir: false,
        doc: 'the colour of a paper strip hanging in the mouth',
      },
      {
        name: 'stripTurn',
        type: 'color',
        ir: false,
        doc: 'the colour the strip changes to, needs stripMix',
      },
      {
        name: 'stripMix',
        type: 'expr',
        ir: false,
        doc: '0 keeps the strip colour, 1 is the stripTurn colour',
      },
      {
        name: 'to',
        type: 'id',
        ir: false,
        doc: 'another tube this one delivers its gas into, through a bent tube from a stopper',
      },
      {
        name: 'dropper',
        type: 'flag',
        ir: false,
        doc: 'a dropper over the mouth, a drop falls when this turns true',
      },
      {
        name: 'label',
        type: 'str',
        ir: false,
        doc: 'the text above the tube, usually the reagent',
      },
      {
        name: 'under',
        type: 'str',
        ir: false,
        doc: 'the text below the tube, usually what it is',
      },
    ],
    common: OBJECT_COMMON.filter((p) => ['show', 'alpha', 'context'].includes(p.name)),
    example:
      'scene plane {\n  x: [-5, 5]\n  y: [-2, 7]\n  aspect: equal\n  axes: false\n  bool added = false\n  tube cl = (-2.4, 0) { liquid: colourless, solid: white, amount: added, settled: true, label: "$\\mathrm{AgNO_3}$", under: "$\\mathrm{Cl^-}$" }\n  tube br = (0, 0) { liquid: colourless, solid: paleyellow, amount: added, settled: true, under: "$\\mathrm{Br^-}$" }\n  tube i = (2.4, 0) { liquid: colourless, solid: yellow, amount: added, settled: true, under: "$\\mathrm{I^-}$" }\n  toggle added { label: "add silver nitrate" }\n  step "Silver chloride is white." { indicate: cl_solid }\n  step "Silver iodide is the most yellow." { focus: i }\n}',
  },
];
