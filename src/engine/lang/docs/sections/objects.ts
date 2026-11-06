import type { DocSection } from '../types';
import { OBJECTS } from '../../spec/objects';
import { docEntry } from '../../spec';

export const objectsSection: DocSection = {
  id: 'objects',
  title: 'Objects',
  description:
    'Objects are the visual elements of a scene. Properties go in a trailing `{ key: value }` block — omit it entirely if the object needs no configuration. All objects accept: `color`, `style` (solid/dashed/dotted), `show:<expr>`, `width:<number>`. **Note:** `curve`, `rect`, `circle`, `polygon`, `arc`, `image` require `plane` scenes; a `numberline` draws `point`, `label`, `line`, `vector` and `brace` (see `numberline`).',
  entries: [
    ...OBJECTS.map(docEntry),
    {
      keyword: 'numberline',
      syntax: 'line | vector | brace <id> = (x1, 0) -> (x2, 0) { [props] }',
      description:
        'On a numberline every position is `(x, 0)` and y is ignored. A `line` is a thick band between its two x values, and a `point` marks each end, with `open` for an end that is left out, so (-2, 3] is a band, an open point at -2 and a closed one at 3. A band whose end lies past the axis runs off the edge with an arrowhead, which makes it a ray. A `vector` is a jump, an arc above the axis from x1 to x2 with the arrowhead at x2. A `brace` sits above the axis over [x1, x2] with its label. A band has two ends, so `through:` and `slope:` are errors here, and `draw:` and `ghost:` work only on a `point`.',
      tier: 'annotations',
      example:
        'scene numberline {\n  x: [-5, 8]\n  line interval = (-2, 0) -> (3, 0) { color: primary }\n  point lo = (-2, 0) { color: primary, open }\n  point hi = (3, 0) { color: primary }\n  line ray = (5, 0) -> (99, 0) { color: accent }\n  point start = (5, 0) { color: accent }\n  vector jump = (-5, 0) -> (-2, 0) { color: neutral }\n  label step at (-3.5, 0) = "+3" { anchor: middle }\n}',
    },
    {
      keyword: 'context',
      syntax: '<object> { context }',
      description:
        'A bare flag on any object in a plane, numberline or space3 scene. The object steps back: neutral grey, hairline width, half-strength fill, labels in the axis grey, whatever its `color:` says. Use it for supporting geometry, so the thing being taught is the only thing at full strength. A timeline `focus` still dims on top.',
      example:
        'curve f = x^2 { color: primary, label: "f(x)" }\nline tangent = (1, 1) -> (2, 3) { context }',
    },
  ],
};
