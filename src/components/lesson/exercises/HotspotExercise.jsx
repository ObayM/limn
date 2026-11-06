'use client';
import { CheckCircle2, XCircle, Crosshair } from 'lucide-react';
import RichText from '../RichText';
import { useT } from '@/components/i18n/LocaleProvider';

export default function HotspotExercise({ slide, value, checked, correct, revealAnswer = true }) {
  const t = useT();
  const ex = slide.exercise;
  const tapped = Array.isArray(value);

  return (
    <div className="flex flex-col">
      <RichText className="read scroll-quiet mb-4 block font-semibold leading-[calc(1.75*var(--lead))] text-neutral-900">
        {ex.prompt}
      </RichText>

      {!checked && (
        <div className="flex items-center gap-2 text-sm text-neutral-500">
          <Crosshair className="w-4 h-4 shrink-0" />
          {t(tapped ? 'exercise.hotspotMarked' : 'exercise.hotspotPrompt')}
        </div>
      )}

      {checked &&
        (correct ? (
          <div className="flex items-center gap-2 text-sm font-medium text-success-700">
            <CheckCircle2 className="w-5 h-5 shrink-0" /> {t('exercise.onTarget')}
          </div>
        ) : (
          <div className="flex items-center gap-2 text-sm font-medium text-danger-600">
            <XCircle className="w-5 h-5 shrink-0" />
            {ex.miss || t('exercise.notQuite')}
          </div>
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
