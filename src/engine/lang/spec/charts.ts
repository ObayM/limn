import type { ConstructSpec } from './types';

export const PARTOGRAPH = `scene plane {
  x: [0, 12]
  y: [0, 10]
  grid
  xlabel: "hours since admission"
  ylabel: "cervix (cm)"
  line alert = (0, 3) -> (7, 10) { color: neutral }
  line action = (4, 3) -> (11, 10) { color: neutral, style: dashed }
  label at (3.2, 7.4) = "alert" { color: neutral }
  label at (9.4, 7.2) = "action" { color: neutral }
  plot cervix = [(0, 3), (2, 4), (4, 4.5), (6, 5)] { dots }
  param h = 0 { range: [0, 6], step: 0.5 }
  point now = (h, cervix(h)) { drag: x -> h, color: accent, label: "\${fixed(cervix(h), 1)} cm at \${h} h" }
}
goal "Drag to the hour her line meets the action line" { when: abs(h - 6) < 0.3, showme: { h: 6 } }`;

export const CTG = `scene plane {
  x: [0, 20]
  y: [60, 200]
  grid
  xlabel: "minutes"
  ylabel: "fetal heart rate (bpm)"
  band normal { y: [120, 160], label: "normal baseline" }
  plot fhr = [(0, 140), (2, 144), (4, 138), (6, 142), (8, 140), (10, 136), (11, 128), (12, 112), (13, 104), (14, 110), (15, 124), (16, 136), (18, 140), (20, 142)]
}`;

export const FALLS = `scene plane {
  xlabel: "month"
  ylabel: "falls on the ward"
  band target { y: [0, 4], label: "target" }
  bars falls { "Jan": 9, "Feb": 7, "Mar": 5, "Apr": 3 }
}`;

export const CHARTS: readonly ConstructSpec[] = [
  {
    keyword: 'plot',
    family: 'object',
    spaces: ['plane'],
    tier: 'charts',
    syntax: 'plot <id> = [(x, y), (x, y), ...] { [dots], [label: "..."], [color], [style], [show] }',
    doc: 'Measured data in a `scene plane`, joined point to point by straight lines: a trace, a trend, results from a table. The points are numbers, sorted by x, one y for each x, at most 60, all inside the scene\'s `x:` and `y:`. `dots` marks each measured point. The id reads the data as a function: `rate(37)` is the value at 37, along the drawn lines, and past either end it holds the end value. So `point p = (h, rate(h)) { drag: x -> h }` slides along the data, and `${fixed(rate(h), 1)}` shows the value under it. A formula is a `curve`, not a plot.',
    props: [
      { name: 'dots', type: 'flag', doc: 'a dot on each measured point' },
      { name: 'label', type: 'str', doc: 'a few words at the end of the line, for telling two plots apart' },
      { name: 'color', type: 'color', doc: '`primary` unless set' },
      { name: 'style', type: { enum: ['solid', 'dashed', 'dotted'] } },
      { name: 'width', type: 'num' },
      { name: 'show', type: 'expr', doc: 'draw it only while this is true' },
      { name: 'alpha', type: 'expr' },
      { name: 'context', type: 'flag' },
    ],
    example: PARTOGRAPH,
  },
  {
    keyword: 'band',
    family: 'object',
    spaces: ['plane'],
    tier: 'charts',
    syntax: 'band <id> { y: [from, to] | x: [from, to], [label: "..."], [color], [show] }',
    doc: 'A labelled range across the whole `scene plane`: `y:` for a range of values (a normal range, a target zone), `x:` for a stretch of x (a phase, an optimum). Drawn as a faint fill with its label in the top left. Its id names it for `step` (`focus`, `indicate`) and `hotspot { target part <id> }`.',
    props: [
      { name: 'x', type: 'list', shows: '[from, to]', doc: 'a stretch of x, drawn top to bottom' },
      { name: 'y', type: 'list', shows: '[from, to]', doc: 'a range of values, drawn left to right' },
      { name: 'label', type: 'str', doc: 'what the range is' },
      { name: 'color', type: 'color', doc: 'its fill; neutral unless set' },
      { name: 'show', type: 'expr', doc: 'draw it only while this is true' },
      { name: 'alpha', type: 'expr' },
    ],
    example: CTG,
  },
  {
    keyword: 'bars',
    family: 'object',
    spaces: ['plane'],
    tier: 'charts',
    syntax: 'bars <id> { "category": <number>, "category": <number>, ..., [color], [show] }',
    doc: "A bar chart in a `scene plane`, one bar per category, left to right, its name under it. Leave out the scene's `x:` and `y:` and the bars set them; `xlabel`, `ylabel`, `band` and `grid` work as on any plane. Bar k from the left is the part `<id>_k` (`falls_2`), for `hotspot { target part falls_2 }`, `path:` and `place` pins; the id alone is every bar.",
    props: [
      { name: 'color', type: 'color', doc: '`primary` unless set' },
      { name: 'show', type: 'expr', doc: 'draw them only while this is true' },
      { name: 'alpha', type: 'expr' },
    ],
    example: FALLS,
  },
];
