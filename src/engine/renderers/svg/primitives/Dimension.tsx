import { resolveColor, dash } from '@/engine/colors';
import type { PrimProps } from '@/engine/renderers/svg/types';
import { useSceneText } from '@/engine/artex/context';
import { NOTE_STROKE, NoteText, along, frame, segment, type Vec } from './note';

const OFFSET = 14;
const CAP = 5;

export default function Dimension({ obj, scope, cx }: PrimProps) {
  const sceneText = useSceneText();
  const ends = segment(obj, scope, cx);
  const offset = obj.offset ?? OFFSET;
  const f = ends && frame(ends[0], ends[1], offset < 0);
  if (!ends || !f) return null;
  const { n } = f;
  const by = Math.abs(offset);
  const a = along(ends[0], n, by);
  const b = along(ends[1], n, by);
  const mid: Vec = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  const color = resolveColor(obj.color ?? 'neutral');
  const sw = obj.strokeWidth ?? NOTE_STROKE;
  const cap = (p: Vec) => {
    const [x1, y1] = along(p, n, -CAP);
    const [x2, y2] = along(p, n, CAP);
    return <line x1={x1} y1={y1} x2={x2} y2={y2} />;
  };

  return (
    <g>
      <g stroke={color} strokeWidth={sw} strokeLinecap="round">
        <line x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} strokeDasharray={dash(obj.style)} />
        {cap(a)}
        {cap(b)}
      </g>
      {obj.label && (
        <NoteText p={mid} away={n} color={color} text={obj.label} scope={scope} show={sceneText} />
      )}
    </g>
  );
}
