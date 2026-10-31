import type { ConstructSpec } from './types';
import { OBJECT_COMMON } from './objects';

export const CHEM: readonly ConstructSpec[] = [
  {
    keyword: 'molecule',
    family: 'object',
    spaces: ['plane'],
    tier: 'chem',
    syntax:
      'molecule <id> = "<SMILES>" { [at: (x, y)], [view: full | condensed | skeletal], [size: <n>], [props] }',
    doc: 'Draws a molecule from its SMILES string, the way the book draws it. `full` shows every atom and every hydrogen (methane is a carbon with four bonds), `condensed` writes the hydrogens into the carbons (`CH3`, `CH2`) and draws only the chain, `skeletal` is the zig-zag with a bare line for each carbon. A single ring of benzene gets its circle. The scene must say `aspect: equal`, so the bond angles stay true. `at` is where the middle of the drawing sits (default (0, 0)). `size` is the length of one drawn bond in scene units (default 1; in `full` view a C-C bond is two of them, because the C-H bonds are one). Atom text grows with the scene, so a bigger `size` means bigger letters. A SMILES that does not parse, or an atom with too many bonds, is a compile error that points at the column. The drawing is ordinary objects: `<id>` names the whole molecule in `indicate`, `focus`, `surround` and `morph`, `<id>_C2` is the second carbon (counted in SMILES order, `<id>_O1`, `<id>_Cl1`), `<id>_C1_C2` is the bond between two atoms and `<id>_C1_H2` a bond to a drawn hydrogen. A carbon with no letter in the skeletal view has no object of its own, only its bonds do. A functional group in it is a group too: `<id>_OH` lights every hydroxyl (its O, its H and the bond between them), and the names are `OH`, `COOH`, `CHO`, `ketone`, `ester`, `ether`, `NH2`, `F`, `Cl`, `Br`, `I`, `alkene`, `alkyne` and `benzene` (a group the molecule does not have is an error in `indicate`). Labels read the molecule: `{formula(<id>)}` is its formula in Hill order (C₂H₆O, or C_{2}H_{6}O in a `tex` label) and `{mass(<id>)}` its molar mass in g/mol, both filled in at compile time from a molecule declared above the label. To move or turn a molecule with a param, put it in a `group`.',
    props: [
      {
        name: 'at',
        type: 'pair',
        ir: false,
        doc: 'where the middle of the drawing sits (default (0, 0))',
      },
      {
        name: 'view',
        type: { enum: ['full', 'condensed', 'skeletal'] },
        ir: false,
        doc: 'how it is drawn (default full)',
      },
      {
        name: 'size',
        type: 'num',
        ir: false,
        doc: 'scene units per drawn bond, text scales with it (default 1)',
      },
    ],
    common: OBJECT_COMMON.filter((p) =>
      ['color', 'show', 'width', 'alpha', 'context'].includes(p.name)
    ),
    example:
      'scene plane {\n  x: [-6, 6]\n  y: [-2, 2]\n  aspect: equal\n  molecule alcohol = "CC(C)O" { view: condensed, at: (-3, 0), size: 1.2 }\n  molecule ring = "c1ccccc1" { view: skeletal, at: (3, 0) }\n  label at (-3, -1.6) = "{formula(alcohol)}, M = {mass(alcohol)}" { anchor: middle }\n  step "The OH group makes it an alcohol." { indicate: alcohol_OH }\n  step "Benzene, with its circle." { focus: ring }\n}',
  },
  {
    keyword: 'name',
    family: 'exercise',
    tier: 'chem',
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
];
