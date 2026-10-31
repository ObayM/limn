import type { DocSection } from '../types';
import { CONTROLS } from '../../spec/controls';
import { docEntry } from '../../spec';

export const controlsSection: DocSection = {
  id: 'controls',
  title: 'Controls',
  description:
    'Controls are the interactive widgets the learner uses. They write to state variables, which re-evaluates all object expressions.',
  entries: [...CONTROLS.map(docEntry)],
};
