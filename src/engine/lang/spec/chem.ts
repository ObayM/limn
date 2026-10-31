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
    doc: 'Draws a molecule from its SMILES string, the way the book draws it. `full` shows every atom and every hydrogen (methane is a carbon with four bonds), `condensed` writes the hydrogens into the carbons (`CH3`, `CH2`) and draws only the chain, `skeletal` is the zig-zag with a bare line for each carbon. A single ring of benzene gets its circle. The scene must say `aspect: equal`, so the bond angles stay true. `at` is where the middle of the drawing sits (default (0, 0)). `size` is the length of one drawn bond in scene units (default 1; in `full` view a C-C bond is two of them, because the C-H bonds are one). Atom text grows with the scene, so a bigger `size` means bigger letters. A SMILES that does not parse, or an atom with too many bonds, is a compile error that points at the column. The drawing is ordinary objects: `<id>` names the whole molecule in `indicate`, `focus`, `surround` and `morph`, `<id>_C2` is the second carbon (counted in SMILES order, `<id>_O1`, `<id>_Cl1`), `<id>_C1_C2` is the bond between two atoms and `<id>_C1_H2` a bond to a drawn hydrogen. A carbon with no letter in the skeletal view has no object of its own, only its bonds do. To move or turn a molecule with a param, put it in a `group`.',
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
      'scene plane {\n  x: [-6, 6]\n  y: [-2, 2]\n  aspect: equal\n  molecule alcohol = "CC(C)O" { view: condensed, at: (-3, 0), size: 1.2 }\n  molecule ring = "c1ccccc1" { view: skeletal, at: (3, 0) }\n  step "Propan-2-ol, written out." { indicate: alcohol_O1 }\n  step "Benzene, with its circle." { focus: ring }\n}',
  },
];
