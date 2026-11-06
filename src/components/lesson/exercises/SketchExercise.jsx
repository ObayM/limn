'use client';
import { CheckCircle2, XCircle, Pencil, RotateCcw } from 'lucide-react';
import RichText from '../RichText';
import { useT } from '@/components/i18n/LocaleProvider';
import { sketchGap } from '@/engine/checks/geometry';

const PROMPT_KEY_BY_MODE = {
  curve: 'exercise.sketchCurve',
  points: 'exercise.sketchPoints',
  line: 'exercise.sketchLine',
};

export default function SketchExercise({
  slide,
  value,
  checked,
  correct,
  onChange,
  revealAnswer = true,
}) {
  const t = useT();
  const ex = slide.exercise;
  const hasDrawn = Array.isArray(value) && value.length > 0;
  const overlaid = checked && revealAnswer && ex.overlay && ex.follows !== undefined;
  const within = overlaid
    ? Math.round(sketchGap(value, ex.follows, ex.over, ex.tol).within * 100)
    : null;

  return (
    <div className="flex flex-col">
      <RichText className="read scroll-quiet mb-4 block font-semibold leading-[calc(1.75*var(--lead))] text-neutral-900">
        {ex.prompt}
      </RichText>

      {!checked && (
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-sm text-neutral-500">
            <Pencil className="w-4 h-4 shrink-0" />
            {t(PROMPT_KEY_BY_MODE[ex.mode])}
          </div>
          {hasDrawn && (
            <button
              onClick={() => onChange(null)}
              className="tap-target-h flex items-center gap-1 text-[0.9375rem] font-medium text-neutral-500 hover:text-neutral-900 transition-colors"
            >
              <RotateCcw className="w-3.5 h-3.5" /> {t('exercise.clear')}
            </button>
          )}
        </div>
      )}

      {checked &&
        (correct ? (
          <div className="flex items-center gap-2 text-sm font-medium text-success-700">
            <CheckCircle2 className="w-5 h-5 shrink-0" /> {t('exercise.goodMatch')}
          </div>
        ) : (
          <div className="flex items-center gap-2 text-sm font-medium text-danger-600">
            <XCircle className="w-5 h-5 shrink-0" /> {t('exercise.notQuite')}
          </div>
        ))}

      {within !== null && (
        <p className="read-sm mt-2 text-neutral-500">
          {within === 100
            ? t('exercise.sketchAllWithin')
            : t('exercise.sketchWithin', { pct: within })}
        </p>
      )}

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
