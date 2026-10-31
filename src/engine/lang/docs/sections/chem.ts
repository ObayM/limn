import type { DocSection } from '../types';
import { CHEM } from '../../spec/chem';
import { docEntry } from '../../spec';

export const chemSection: DocSection = {
  id: 'chem',
  tier: 'chem',
  title: 'Chemistry',
  description:
    'A `molecule` is drawn from a SMILES string in a `scene plane` that says `aspect: equal`. SMILES writes a structure as text: `C` is carbon, `=` and `#` are double and triple bonds, a branch goes in parentheses, a ring is a digit that opens and closes, and lowercase letters are aromatic (`c1ccccc1` is benzene). Hydrogens are filled in from the valences, so `CCO` is ethanol. Elements outside C, N, O, S, P, F, Cl, Br, I need square brackets (`[Na+]`). The compiler does the drawing, so a molecule is plain objects the rest of the scene can point at. In a `scene space3` the same SMILES is a ball-and-stick model (`view: ball`) with the true bond angles, which spins with the camera like any other 3D figure. An `orbitals` is the orbital box diagram of an element or an ion (`"Fe3+"`), filled by the aufbau order and Hund, with the configuration, the unpaired electrons and the magnetic moment available to labels. A `ptable` is the periodic table or a slice of it, with the group names the book uses, and a `hotspot` can target its cells. A `configuration` exercise has the student fill those boxes by tapping, checked against the same logic. A `reaction` is a reaction SMILES (`reactants>>products`) with atom maps that says which atom becomes which, and morphs the one picture into the other as `by` goes from 0 to 1.',
  entries: CHEM.map(docEntry),
};
