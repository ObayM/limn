import type { DocSection } from '../types';

export const annotationsSection: DocSection = {
  id: 'annotations',
  title: 'Annotations',
  ai: false,
  description:
    'Marks drawn over a diagram to say what it shows: a span, a length, a slope, an angle, a pointer, a region. They are sized in pixels, so they stay the same size when the axes change, and they take `color`, `show`, `width` and `alpha`. They work in `plane` and `circuit` scenes. A mark sits on the left of its segment as you walk from the first point to the second, so a segment written left to right carries its mark above.',
  entries: [
    {
      keyword: 'brace',
      syntax: 'brace <id> = (x1,y1) -> (x2,y2) { [label: "<text>"], [flip] }',
      description:
        'A curly brace spanning two points, with its label at the tip. Use it to name an interval or a group. `flip` puts it on the other side.',
      props: [
        { name: 'label', type: 'string', description: 'text at the tip, `${expr}` is live' },
        { name: 'flip', type: 'flag', description: 'draw on the other side of the segment' },
      ],
      example:
        'param w = 3 { range: [1, 5] }\nline base = (0, 0) -> (w, 0)\nbrace span = (0, 0) -> (w, 0) { label: "${w} s", flip }\nslider w',
    },
    {
      keyword: 'dimension',
      syntax:
        'dimension <id> = (x1,y1) -> (x2,y2) { [label: "<text>"], [offset: <pixels>], [style: dashed] }',
      description:
        'A measuring line beside a segment, with a cap at each end and its label outside. `offset:` is how far it stands off in pixels (14 by default); a negative offset moves it to the other side.',
      props: [
        { name: 'label', type: 'string', description: 'text beside the line, `${expr}` is live' },
        { name: 'offset', type: 'number', description: 'pixels away from the segment' },
      ],
      example:
        'rect box = (0, 0) { w: 4, h: 2 }\ndimension wide = (0, 2) -> (4, 2) { label: "4 m" }\ndimension tall = (4, 2) -> (4, 0) { label: "2 m" }',
    },
    {
      keyword: 'slope',
      syntax:
        'slope <id> = (x1,y1) -> (x2,y2) { [run: "<text>"], [rise: "<text>"], [over], [style: solid] }',
      description:
        'A slope triangle between two points of a line or a curve: a horizontal run and a vertical rise, each with its own label outside the triangle. The corner sits under the second point; `over` puts it over the first one instead. Dashed unless `style:` says otherwise.',
      props: [
        { name: 'run', type: 'string', description: 'label on the horizontal leg' },
        { name: 'rise', type: 'string', description: 'label on the vertical leg' },
        { name: 'over', type: 'flag', description: 'corner at (x1, y2) instead of (x2, y1)' },
      ],
      example:
        'curve q = 2*x { color: charge }\nslope tri = (0.5, 1) -> (2.5, 5) { run: "Δt = 2 s", rise: "ΔQ = 4 C" }',
    },
    {
      keyword: 'callout',
      syntax: 'callout [id] at (x, y) = "<text>" { to: (tx, ty), [size: <n>] }',
      description:
        'A note at (x, y) with a leader line to the thing it is about, ending in a dot at `to:`. The text turns away from the target by itself, so the line never runs through it.',
      props: [
        { name: 'to', type: '(x, y)', description: 'the point the leader ends on', required: true },
        { name: 'size', type: 'number', description: 'font size in pixels (14 by default)' },
      ],
      example:
        'curve f = 4 - (x - 2)^2\ncallout at (3.6, 4.6) = "the highest point" { to: (2, 4) }',
    },
    {
      keyword: 'angle',
      syntax:
        'angle <id> = [(ax,ay), (vx,vy), (bx,by)] { [label: "<text>"], [r: <pixels>], [right] }',
      description:
        'The angle at the middle point between the rays to the other two, drawn as an arc on the screen, so it matches what the eye sees even when the two axes have different scales. It always marks the smaller angle. `right` draws the square corner of a right angle.',
      props: [
        { name: 'label', type: 'string', description: 'text just outside the arc' },
        { name: 'r', type: 'number', description: 'arc radius in pixels (24 by default)' },
        { name: 'right', type: 'flag', description: 'a square corner instead of an arc' },
      ],
      example:
        'line ground = (0, 0) -> (5, 0)\nline ramp = (0, 0) -> (4, 3)\nangle tilt = [(5, 0), (0, 0), (4, 3)] { label: "θ" }',
    },
    {
      keyword: 'highlight',
      syntax: 'highlight <id> = (x1,y1) -> (x2,y2) { [pad: <pixels>], [opacity: <n>] }',
      description:
        'A flat tinted box between two corners, to pull the eye to a region. Write it before the objects it sits behind. `pad:` grows it by that many pixels on every side.',
      props: [
        { name: 'pad', type: 'number', description: 'extra pixels on every side' },
        { name: 'opacity', type: 'number', description: 'fill opacity (0.16 by default)' },
      ],
      example: 'highlight zone = (1, 0) -> (2, 4) { color: warning }\ncurve f = x^2',
    },
  ],
};
