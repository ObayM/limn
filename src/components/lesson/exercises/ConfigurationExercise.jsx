'use client';
import { Check, X } from 'lucide-react';
import RichText from '../RichText';
import { useT } from '@/components/i18n/LocaleProvider';
import { ARROW } from '@/engine/chem/orbitals';
import { wrongConfigurationHit, tapBox } from '@/engine/checks/configuration';

const WORDS = { 0: 'boxEmpty', 1: 'boxUp', 2: 'boxPair', d: 'boxDown' };

function Arrow({ x, up }) {
  const [from, to] = up ? [ARROW.head, ARROW.tail] : [ARROW.tail, ARROW.head];
  const dir = up ? 1 : -1;
  const tip = to;
  const wing = 0.13;
  return (
    <g>
      <line
        x1={x}
        x2={x}
        y1={from}
        y2={tip + dir * 0.06}
        stroke="currentColor"
        strokeWidth={0.055}
        strokeLinecap="round"
      />
      <polygon
        points={`${x},${tip} ${x - wing * 0.7},${tip + dir * wing * 1.6} ${x + wing * 0.7},${tip + dir * wing * 1.6}`}
        fill="currentColor"
      />
    </g>
  );
}

function Cell({ cell }) {
  const both = cell === '2';
  return (
    <svg viewBox="0 0 1 1" className="h-full w-full" aria-hidden="true">
      {(cell === '1' || both) && <Arrow x={both ? ARROW.left : ARROW.middle} up />}
      {(cell === 'd' || both) && <Arrow x={both ? ARROW.right : ARROW.middle} up={false} />}
    </svg>
  );
}

export function Boxes({ shells, core, value, tone = '', onTap }) {
  const t = useT();
  return (
    <div dir="ltr" className="flex flex-wrap items-end gap-x-4 gap-y-3">
      {core && (
        <span className="read pb-8 text-neutral-800" data-core={core}>
          [{core}]
        </span>
      )}
      {shells.map((name, si) => (
        <div key={name} className="flex flex-col items-center gap-1">
          <div className="flex">
            {[...value[si]].map((cell, bi) => {
              const label = `${name} ${bi + 1}, ${t(`exercise.${WORDS[cell]}`)}`;
              const cls = `-ml-px h-11 w-11 shrink-0 border-[1.5px] first:ml-0 first:rounded-l-lg last:rounded-r-lg ${tone}`;
              return onTap ? (
                <button
                  key={bi}
                  type="button"
                  onClick={() => onTap(si, bi)}
                  aria-label={label}
                  data-cell={`${name}-${bi + 1}`}
                  className={`${cls} bg-card text-neutral-800 transition-colors hover:bg-neutral-50`}
                >
                  <Cell cell={cell} />
                </button>
              ) : (
                <div
                  key={bi}
                  role="img"
                  aria-label={label}
                  data-cell={`${name}-${bi + 1}`}
                  className={`${cls} bg-card text-neutral-800`}
                >
                  <Cell cell={cell} />
                </div>
              );
            })}
          </div>
          <span className="text-sm font-medium text-neutral-600">{name}</span>
        </div>
      ))}
    </div>
  );
}

export default function ConfigurationExercise({
  slide,
  value,
  checked,
  correct,
  onChange,
  revealAnswer = true,
}) {
  const t = useT();
  const ex = slide.exercise;
  const hit = wrongConfigurationHit(ex, value);
  const why = ex.wrong?.find((w) => w.why && hit(w))?.why;
  const tone = !checked
    ? 'border-neutral-300'
    : correct
      ? 'border-success-500 bg-success-50 text-success-700'
      : 'border-danger-600 bg-danger-50 text-danger-600';

  return (
    <div className="flex flex-col">
      <RichText className="read scroll-quiet mb-4 block font-semibold leading-[calc(1.75*var(--lead))] text-neutral-900">
        {ex.prompt}
      </RichText>

      <div className="flex items-center gap-2.5">
        <Boxes
          shells={ex.shells}
          core={ex.core}
          value={value}
          tone={tone}
          onTap={checked ? undefined : (si, bi) => onChange(tapBox(value, si, bi))}
        />
        {checked && (
          <span className="grid h-[22px] w-[22px] shrink-0 place-items-center" aria-hidden="true">
            {correct ? (
              <Check className="h-5 w-5" strokeWidth={3} />
            ) : (
              <X className="h-5 w-5 text-danger-600" strokeWidth={3} />
            )}
          </span>
        )}
      </div>

      {checked && !correct && (
        <div className="mt-3">
          <p className="read-md mb-2 text-danger-600">
            {revealAnswer ? t('exercise.answerIs') : t('exercise.notQuite')}
          </p>
          {revealAnswer && (
            <Boxes shells={ex.shells} core={ex.core} value={ex.answer} tone="border-neutral-300" />
          )}
        </div>
      )}

      {checked && !correct && why && (
        <RichText className="read-md mt-2 block text-danger-600">{why}</RichText>
      )}

      {checked && (correct || revealAnswer) && ex.explanation && (
        <RichText
          className="read-md mt-3.5 block rounded-xl bg-neutral-50 px-5 py-4 text-neutral-800"
          fullFractions
        >
          {ex.explanation}
        </RichText>
      )}
    </div>
  );
}
