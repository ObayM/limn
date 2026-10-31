import type { DocSection } from '../types';
import { ANNOTATIONS } from '../../spec/annotations';
import { docEntry } from '../../spec';

export const annotationsSection: DocSection = {
  id: 'annotations',
  tier: 'annotations',
  title: 'Annotations',
  description:
    'Marks drawn over a diagram to say what it shows: a span, a length, a slope, an angle, a pointer, a region. They are sized in pixels, so they stay the same size when the axes change, and they take `color`, `show`, `width` and `alpha`. They work in `plane` and `circuit` scenes. A mark sits on the left of its segment as you walk from the first point to the second, so a segment written left to right carries its mark above.',
  entries: [...ANNOTATIONS.map(docEntry)],
};
