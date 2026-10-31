import type { DocSection } from '../types';
import { TIMELINE } from '../../spec/timeline';
import { docEntry } from '../../spec';

export const timelineSection: DocSection = {
  id: 'timeline',
  title: 'Timeline',
  description:
    'A timeline is a sequence of steps the learner plays through in order. Each step can narrate, set state instantly, or animate to new values. Great for walkthroughs and guided reveals.',
  entries: [...TIMELINE.map(docEntry)],
};
