import type { DocSection } from '../types';
import { OBJECTS } from '../../spec/objects';
import { docEntry } from '../../spec';

export const objectsSection: DocSection = {
  id: 'objects',
  title: 'Objects',
  description:
    'Objects are the visual elements of a scene. Properties go in a trailing `{ key: value }` block — omit it entirely if the object needs no configuration. All objects accept: `color`, `style` (solid/dashed/dotted), `show:<expr>`, `width:<number>`. **Note:** `curve`, `line`, `rect`, `circle`, `polygon`, `vector`, `arc`, `image` require `plane` scenes; only `point` and `label` work on `numberline` scenes.',
  entries: [
    ...OBJECTS.map(docEntry),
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
