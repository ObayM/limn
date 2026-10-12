import { resolveColor, dash } from '@/engine/colors';
import type { PrimProps } from '@/engine/renderers/svg/types';
import { useSceneText } from '@/engine/artex/context';
import { NOTE_STROKE, NoteText, segment, type Vec } from './note';

export default function Slope({ obj, scope, cx }: PrimProps) {
  const sceneText = useSceneText();
  const ends = segment(obj, scope, cx);
  if (!ends) return null;
  const [a, b] = ends;
  if (Math.abs(b[0] - a[0]) < 1 || Math.abs(b[1] - a[1]) < 1) return null;
  const corner: Vec = obj.over ? [a[0], b[1]] : [b[0], a[1]];
  const run: [Vec, Vec] = obj.over ? [corner, b] : [a, corner];
  const rise: [Vec, Vec] = obj.over ? [a, corner] : [corner, b];
  const inside: Vec = [(a[0] + b[0]) / 2 - corner[0], (a[1] + b[1]) / 2 - corner[1]];
  const color = resolveColor(obj.color ?? 'neutral');
  const note = { color, scope, show: sceneText };

  return (
    <g>
      <path
        d={`M ${a[0]} ${a[1]} L ${corner[0]} ${corner[1]} L ${b[0]} ${b[1]}`}
        fill="none"
        stroke={color}
        strokeWidth={obj.strokeWidth ?? NOTE_STROKE}
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeDasharray={dash(obj.style ?? 'dashed')}
      />
      {obj.run && (
        <NoteText
          p={[(run[0][0] + run[1][0]) / 2, corner[1]]}
          away={[0, inside[1] > 0 ? -1 : 1]}
          text={obj.run}
          {...note}
        />
      )}
      {obj.rise && (
        <NoteText
          p={[corner[0], (rise[0][1] + rise[1][1]) / 2]}
          away={[inside[0] > 0 ? -1 : 1, 0]}
          text={obj.rise}
          {...note}
        />
      )}
    </g>
  );
}
