import { useMemo } from 'react';
import { drawMolecule, FONT_U, labelParts, symbolOf, labelBox } from '@/engine/chem/draw';

const PAD = 0.6;
const LIFT = { base: 0, sub: 0.2, sup: -0.4 };

function Label({ a }) {
  const parts = labelParts(a.text);
  const font = FONT_U;
  return (
    <text
      x={a.x - labelBox(symbolOf(a.text)).left * font}
      y={-a.y + 0.36 * font}
      direction="ltr"
      style={{ unicodeBidi: 'isolate' }}
      fontSize={font}
      fontWeight={500}
      fill="currentColor"
    >
      {parts.map((p, i) => {
        const dy = (LIFT[p.kind] - (i ? LIFT[parts[i - 1].kind] : 0)) * font;
        return (
          <tspan key={i} dy={dy || undefined} fontSize={p.kind === 'base' ? undefined : font * 0.7}>
            {p.s}
          </tspan>
        );
      })}
    </text>
  );
}

export default function MoleculeFigure({ smiles, view, label }) {
  const d = useMemo(() => drawMolecule(smiles, view), [smiles, view]);
  const w = d.width + PAD * 2;
  const h = d.height + PAD * 2;
  return (
    <div dir="ltr" className="mb-4 flex justify-center text-neutral-800">
      <svg
        role="img"
        aria-label={label}
        viewBox={`${-w / 2} ${-h / 2} ${w} ${h}`}
        style={{ width: `min(100%, ${Math.max(w * 44, 160)}px)` }}
        data-molecule={smiles}
      >
        {d.bonds.flatMap((b) =>
          b.lines.map((l) => (
            <line
              key={l.id}
              x1={l.x1}
              y1={-l.y1}
              x2={l.x2}
              y2={-l.y2}
              stroke="currentColor"
              strokeWidth={0.045}
              strokeLinecap="round"
            />
          ))
        )}
        {d.rings.map((r) => (
          <circle
            key={r.id}
            cx={r.x}
            cy={-r.y}
            r={r.r}
            fill="none"
            stroke="currentColor"
            strokeWidth={0.045}
          />
        ))}
        {[...d.atoms, ...d.hydrogens].map((a) => (
          <Label key={a.id} a={a} />
        ))}
      </svg>
    </div>
  );
}
