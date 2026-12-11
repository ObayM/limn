import type { DocSection } from '../types';
import { CHARTS, CTG, PARTOGRAPH } from '../../spec/charts';
import { docEntry } from '../../spec';

export const chartsSection: DocSection = {
  id: 'charts',
  tier: 'charts',
  title: 'Charts',
  description:
    'Charts are a `scene plane` with data in it: `plot` draws measured points joined by straight lines, `bars` draws one bar per category (falls per month, cases per ward), `band` marks a labelled range such as a normal baseline, and `xlabel:`/`ylabel:` say what each axis measures. Use them when the learner should read a value or a pattern off data: a CTG, a partograph, a vitals trend, a growth chart, rate against temperature, a titration curve. Add `grid` so the tick numbers show, and pick `x:` and `y:` to hold every point; `bars` do both for you.',
  entries: [
    {
      keyword: 'chart',
      syntax:
        'scene plane {\n  x: [min, max]\n  y: [min, max]\n  grid\n  xlabel: "what x measures (unit)"\n  ylabel: "what y measures (unit)"\n  band <id> { y: [from, to], label: "..." }\n  plot <id> = [(x, y), ...] { dots }\n}',
      description:
        '`xlabel:` and `ylabel:` are scene settings, one per line like `grid`, with the unit in brackets inside the quotes. Each plot id reads its data as a function in any expression, labels and goals included: `cervix(h)` is the value at `h`. A `curve` id works the same way, so `point p = (a, f(a))` stays on `curve f` when f changes.',
      example: CTG,
    },
    {
      keyword: 'reading a plot',
      syntax: '<plot id>(<x>)',
      description:
        'The learner drags along the data and reads it. The point follows the plot because its y is the plot read at its x.',
      example: PARTOGRAPH,
    },
    ...CHARTS.map(docEntry),
  ],
};
