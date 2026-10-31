import type { ConstructSpec } from './types';

export const VIDEO: readonly ConstructSpec[] = [
  {
    keyword: 'video',
    family: 'video',
    syntax:
      'video "<slug>" { title: "<text>", lang: ar | en, subject: math | physics, [lesson: "<lesson key>"], shot ... }',
    doc: 'The whole video. The slug must match the file name. `lesson:` names the lesson the video sends people to.',
    props: [],
  },
  {
    keyword: 'shot',
    family: 'video',
    syntax:
      'shot "<title>" { [id: "<id>"], [enter: zoom (x, y)], [scene <type> { ... }], screen ... }',
    doc: "One continuous picture over one or more screens. Its scene keeps its state from screen to screen, so a wire set moving on screen 5 is still moving on screen 8. A shot with no scene is words only. `enter: zoom (x, y)` pushes the camera into the point (x, y) of the shot before (in that scene's coordinates) and lands on this one.",
    props: [],
  },
  {
    keyword: 'screen',
    family: 'video',
    syntax: 'screen "<title>" { [say: "<note>"], <press> ... }',
    doc: 'What is on the board between two cuts. Every line inside is one Space press, in order: `>` words, `>>` big words, `set`, `animate` and `pause`. Words leave when their screen ends. `say:` is a note for the speaker, shown only in the studio panel. A line split with ` | ` (outside `$...$`) is one press per part, laid out up front so nothing jumps; a line made only of math builds left to right.',
    props: [],
  },
  {
    keyword: 'set',
    family: 'video',
    syntax: 'set { <name>: <value>, ... }',
    doc: "Changes the shot's scene state on a press, at once. The names must be declared in that scene.",
    props: [],
  },
  {
    keyword: 'animate',
    family: 'video',
    syntax:
      'animate { <name>: <number>, ... } { [dur: <ms>], [ease: linear | easeIn | easeOut | easeInOut] }',
    doc: 'Tweens number state on a press. `dur` defaults to 1000 ms, `ease` to `easeInOut`.',
    props: [],
  },
  {
    keyword: 'pause',
    family: 'video',
    syntax: 'pause <seconds>',
    doc: 'The "your turn" timer: a pie that runs down over that many seconds while you stay quiet. It goes away on the next press.',
    props: [],
  },
  {
    keyword: 'gas',
    family: 'video',
    spaces: ['plane'],
    ir: 'gas',
    syntax:
      'gas <id> = (x1, y1) -> (x2, y2) { [props] }  OR  gas <id> along [(x, y), ...] { width: <number>, [props] }',
    doc: 'Free electrons in a conductor, each on its own random walk that never stops: a straight wire between two corners, or a closed loop of wire through the points. `run:` starts them moving (they sit still until then), `drift:` fades in a push towards the second end (round the loop in the order of its points), `electrons:` shows them, `mark:` tints one. Positions come from a seed, so the same seed moves the same way every time. On a loop, `gap:` names a segment (from point i to point i+1) that `open:` breaks, like an open switch.',
    props: [
      { name: 'run', type: 'str', shows: 'bool', doc: 'moving (default still)' },
      { name: 'drift', type: 'str', shows: 'bool', doc: 'the push is on' },
      { name: 'push', type: 'num', doc: 'drift as a share of the random speed, default 0.2' },
      { name: 'electrons', type: 'str', shows: 'bool', doc: 'show the electrons (default true)' },
      { name: 'mark', type: 'str', shows: 'bool', doc: 'tint one electron' },
      { name: 'count', type: 'num', doc: 'how many, default 50' },
      { name: 'seed', type: 'str', doc: 'default the id' },
      { name: 'speed', type: 'num', doc: 'random speed, scene units a second' },
      { name: 'free', type: 'num', doc: 'mean time between collisions, default 0.35 s' },
      { name: 'r', type: 'num', doc: 'electron radius in pixels' },
      { name: 'lattice', type: 'num', doc: 'spacing of the copper ions, 0 for none' },
      { name: 'width', type: 'num', doc: 'a loop only: how thick the wire is' },
      { name: 'gap', type: 'num', doc: 'a loop only: the segment a switch breaks' },
      { name: 'open', type: 'str', shows: 'bool', doc: 'a loop only: the gap is open' },
      { name: 'show', type: 'expr', ir: 'visibleIf' },
    ],
    example:
      'scene plane {\n  x: [-16, 16]\n  y: [-9, 9]\n  axes: false\n  bool moving = true\n  bool battery = false\n  gas e = (-50/3, 2.5) -> (50/3, -2.5) { run: moving, drift: battery }\n  cut c on e at 0 { count: moving }\n  toggle battery { label: "battery" }\n}',
  },
  {
    keyword: 'cut',
    family: 'video',
    spaces: ['plane'],
    syntax: 'cut <id> on <gas> at <x> { [show: <bool>], [count: <bool>] }',
    doc: 'A dashed cut across a straight gas with a counter under it: every electron that crosses to the right adds one, every one that crosses back takes one away, so it counts the net. The count starts when `count:` turns true. With nothing pushing, the count stays within a few of zero (each electron has a partner that crosses back a moment after it), and with `drift:` on it climbs.',
    props: [
      { name: 'show', type: 'expr', ir: false },
      { name: 'count', type: 'expr', ir: false },
    ],
    example:
      'scene plane {\n  x: [-16, 16]\n  y: [-9, 9]\n  axes: false\n  bool moving = true\n  bool battery = false\n  gas e = (-50/3, 2.5) -> (50/3, -2.5) { run: moving, drift: battery }\n  cut c on e at 0 { count: moving }\n  toggle battery { label: "battery" }\n}',
  },
];
