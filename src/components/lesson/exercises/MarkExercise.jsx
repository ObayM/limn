'use client';
import RichText from '../RichText';
import { useT } from '@/components/i18n/LocaleProvider';
import { markScore, markWhys, toggleUnit, unitResult } from '@/engine/checks/mark';

const CHECKED_CLASS = {
  right: 'bg-success-50 text-success-700',
  wrong: 'bg-danger-50 text-danger-700',
  missed: 'underline decoration-dashed decoration-success-500 decoration-2 underline-offset-[6px]',
};

export default function MarkExercise({ slide, value, checked, onChange, revealAnswer = true }) {
  const t = useT();
  const ex = slide.exercise;
  const tapped = Array.isArray(value) ? value : [];
  const byLine = ex.by === 'line';
  const score = markScore(ex, tapped);
  const whys = checked ? markWhys(ex, tapped) : [];

  const toggle = (unit) => {
    if (!checked) onChange(toggleUnit(tapped, unit));
  };

  const stateClass = (unit) => {
    if (!checked)
      return tapped.includes(unit)
        ? 'cursor-pointer bg-primary-100 text-primary-800'
        : 'cursor-pointer hover:bg-neutral-100';
    const result = unitResult(ex, tapped, unit);
    if (result === 'missed' && !revealAnswer) return '';
    return CHECKED_CLASS[result] ?? '';
  };

  const unitSpan = (seg, key) => (
    <span
      key={key}
      role="button"
      tabIndex={checked ? -1 : 0}
      aria-pressed={tapped.includes(seg.unit)}
      aria-disabled={checked || undefined}
      data-unit={seg.unit}
      onClick={() => toggle(seg.unit)}
      onKeyDown={(e) => {
        if (e.key !== 'Enter' && e.key !== ' ') return;
        e.preventDefault();
        toggle(seg.unit);
      }}
      className={`rounded-md transition-colors outline-none focus-visible:ring-2 focus-visible:ring-primary-300 ${
        byLine ? 'flex-1 px-2 py-1' : 'box-decoration-clone -mx-1 px-1 py-0.5'
      } ${stateClass(seg.unit)}`}
    >
      <RichText>{seg.text}</RichText>
    </span>
  );

  return (
    <div className="flex flex-col">
      <RichText className="read scroll-quiet mb-4 block font-semibold leading-[calc(1.75*var(--lead))] text-neutral-900">
        {ex.prompt}
      </RichText>

      <div
        role="group"
        aria-label={t('exercise.markPassage')}
        className={`read-md text-neutral-900 ${byLine ? 'flex flex-col leading-[calc(1.9*var(--lead))]' : 'flex flex-col gap-2 leading-[calc(1.85*var(--lead))]'}`}
      >
        {ex.lines.map((line, i) => (
          <p key={i} dir="auto" className={byLine ? 'flex items-baseline' : ''}>
            {line.length === 0
              ? ' '
              : line.map((seg, j) =>
                  seg.unit === undefined ? (
                    <span key={j} className="whitespace-pre-wrap">
                      {seg.text}
                    </span>
                  ) : (
                    unitSpan(seg, j)
                  )
                )}
          </p>
        ))}
      </div>

      {!checked && tapped.length === 0 && (
        <p className="read-sm mt-4 text-neutral-500">
          {t(byLine ? 'exercise.markHelpLine' : 'exercise.markHelpWord')}
        </p>
      )}

      {checked && (
        <p className="mt-4 text-sm font-medium text-neutral-500">
          {t('exercise.markScore', { found: score.found, total: score.total })}
          {score.extra > 0 && ` · ${t('exercise.markExtra', { n: score.extra })}`}
        </p>
      )}

      {whys.map((why, i) => (
        <RichText key={i} className="read-md mt-2 block text-danger-600">
          {why}
        </RichText>
      ))}

      {checked && revealAnswer && ex.explanation && (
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
