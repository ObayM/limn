import type { DocSection } from '../types';
import { LOGIC } from '../../spec/logic';
import { docEntry } from '../../spec';

export const logicSection: DocSection = {
  id: 'logic',
  title: 'Loops & Logic',
  description:
    'Prism has compile-time loops and conditionals that unroll before the scene is built. They use brace blocks, same as everything else. Generates static objects — the scene structure is always fixed at runtime.',
  entries: [...LOGIC.map(docEntry)],
};
