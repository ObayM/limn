import type { DocSection } from '../types';
import { docEntry, specOf } from '../../spec';

const WIRE = `scene plane {
  x: [-16, 16]
  y: [-9, 9]
  axes: false
  bool moving = true
  bool battery = false
  gas e = (-50/3, 2.5) -> (50/3, -2.5) { run: moving, drift: battery }
  cut c on e at 0 { count: moving }
  toggle battery { label: "battery" }
}`;

export const videoSection: DocSection = {
  id: 'video',
  title: 'Videos',
  ai: false,
  description:
    'A `video` file is a talk over a board, played in the video studio (`/admin/studio/video`) one Space press at a time. It lives in `content/videos/<slug>.prism`. Words pop in with no fade, a scene keeps moving on a real clock while you talk, and nothing on the board is a lesson widget. The electron gas and its cut also work in any lesson scene.',
  entries: [
    docEntry(specOf('video')),
    docEntry(specOf('shot')),
    docEntry(specOf('screen')),
    docEntry(specOf('set')),
    docEntry(specOf('animate')),
    docEntry(specOf('pause')),
    docEntry(specOf('gas')),
    docEntry(specOf('cut')),
  ],
};
