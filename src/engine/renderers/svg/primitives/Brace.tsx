import { resolveColor } from '@/engine/colors';
import type { PrimProps } from '@/engine/renderers/svg/types';
import { useSceneText } from '@/engine/artex/context';
import { NOTE_STROKE, NoteText, along, at, frame, segment, type Vec } from './note';

const DEPTH = 10;

export default function Brace({ obj, scope, cx }: PrimProps) {
  const sceneText = useSceneText();
  const ends = segment(obj, scope, cx);
  const f = ends && frame(ends[0], ends[1], obj.flip);
  if (!ends || !f) return null;
  const [a, b] = ends;
  const { u, n, len } = f;
  const q = Math.min(DEPTH / 2, len / 4);
  const mid: Vec = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  const lift = (p: Vec, by: number) => along(p, n, by);
  const tip = lift(mid, 2 * q);
  const color = resolveColor(obj.color ?? 'neutral');
  const d = [
    `M ${at(a)}`,
    `Q ${at(lift(a, q))} ${at(lift(along(a, u, q), q))}`,
    `L ${at(lift(along(mid, u, -q), q))}`,
    `Q ${at(lift(mid, q))} ${at(tip)}`,
    `Q ${at(lift(mid, q))} ${at(lift(along(mid, u, q), q))}`,
    `L ${at(lift(along(b, u, -q), q))}`,
    `Q ${at(lift(b, q))} ${at(b)}`,
  ].join(' ');

  return (
    <g>
      <path
        d={d}
        fill="none"
        stroke={color}
        strokeWidth={obj.strokeWidth ?? NOTE_STROKE}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {obj.label && (
        <NoteText p={tip} away={n} color={color} text={obj.label} scope={scope} show={sceneText} />
      )}
    </g>
  );
}
