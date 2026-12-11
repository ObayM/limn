import type { DocSection } from '../types';
import { TIMELINE_SPEC } from '../../spec/diagram';
import { docEntry } from '../../spec';

export const datesSection: DocSection = {
  id: 'dates',
  tier: 'timeline',
  title: 'Timelines',
  description:
    'A `scene timeline` puts stretches of time and moments on one axis: the stages of labour, which milk comes on which day, the years of a war. Positions are plain numbers on the axis (days, weeks or years from a start), never dates as text. The compiler packs overlapping spans into lanes, staggers event labels and sizes the scene, so there is no `y:`. Add a `marker` and the learner scrubs through time while the span under it lights up.',
  entries: [
    {
      keyword: 'timeline',
      syntax:
        'scene timeline {\n  x: [start, end]\n  [xlabel: "what the numbers count"]\n  [ticks: <step>]\n  span <id> = [from, to] { label: "..." }\n  event <id> = <at> { label: "..." }\n  [marker <id> = <start>]\n  ...state, controls and steps\n}',
      description:
        '`x:` is the stretch the axis shows, `xlabel:` says what its numbers count, and `ticks:` sets the gap between tick marks (picked for you otherwise). The axis runs left to right in every language. A timeline draws spans, events and one marker, nothing else.',
      example: `scene timeline {
  x: [1900, 1950]
  span ww1 = [1914, 1918] { label: "First World War" }
  span dep = [1929, 1939] { label: "Great Depression" }
  span ww2 = [1939, 1945] { label: "Second World War" }
  event versailles = 1919 { label: "Treaty of Versailles" }
  event crash = 1929 { label: "Wall Street crash" }
  marker year = 1920
}
goal "Drag to a year when both a war and the Depression were going on" { when: year >= 1939 and year <= 1939.5 }`,
    },
    ...TIMELINE_SPEC.map(docEntry),
  ],
};
