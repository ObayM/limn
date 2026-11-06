'use client';
import { useState } from 'react';
import RichText from '../RichText';
import Button from '@/components/ui/Button';
import { useT } from '@/components/i18n/LocaleProvider';
import { ESSAY_GRADES } from './index';

const LABEL = {
  got: 'exercise.essayGot',
  partly: 'exercise.essayPartly',
  missed: 'exercise.essayMissed',
};

const PICKED = {
  got: 'border-success-500 bg-success-50 text-success-700',
  partly: 'border-warning-500 bg-warning-50 text-warning-700',
  missed: 'border-danger-600 bg-danger-50 text-danger-600',
};

export default function EssayExercise({ slide, value, checked, onChange }) {
  const t = useT();
  const ex = slide.exercise;
  const [shown, setShown] = useState(false);
  const open = shown || checked;

  return (
    <div className="flex flex-col">
      <RichText className="read scroll-quiet mb-4 block font-semibold leading-[calc(1.75*var(--lead))] text-neutral-900">
        {ex.prompt}
      </RichText>

      {!open && (
        <>
          <p className="read-md mb-4 text-neutral-500">{t('exercise.essayFirst')}</p>
          <Button onClick={() => setShown(true)} size="lg" className="md:self-start">
            {t('exercise.essayShow')}
          </Button>
        </>
      )}

      {open && (
        <>
          <div className="flex flex-col gap-1 rounded-xl bg-success-50 px-5 py-4">
            <span className="text-sm font-semibold text-success-700">
              {t('exercise.essayModel')}
            </span>
            <RichText blocks className="read-md block text-neutral-900">
              {ex.model}
            </RichText>
          </div>

          <p id={`${slide.id}-grade`} className="mb-2 mt-5 text-sm font-medium text-neutral-500">
            {t('exercise.essayGrade')}
          </p>
          <div
            className="grid grid-cols-3 gap-2"
            role="radiogroup"
            aria-labelledby={`${slide.id}-grade`}
          >
            {ESSAY_GRADES.map((grade) => {
              const picked = checked && value === grade;
              return (
                <button
                  key={grade}
                  type="button"
                  role="radio"
                  aria-checked={picked}
                  disabled={checked}
                  onClick={() => onChange(grade)}
                  className={`min-h-[52px] rounded-xl border-[1.5px] px-2 text-[0.9375rem] font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-500 disabled:cursor-default ${
                    picked
                      ? PICKED[grade]
                      : checked
                        ? 'border-transparent bg-neutral-50 text-neutral-800 opacity-50'
                        : 'border-transparent bg-neutral-50 text-neutral-900 hover:bg-neutral-100'
                  }`}
                >
                  {t(LABEL[grade])}
                </button>
              );
            })}
          </div>

          {checked && ex.explanation && (
            <RichText
              className="read-md mt-3.5 block rounded-xl bg-neutral-50 px-5 py-4 text-neutral-800"
              fullFractions
            >
              {ex.explanation}
            </RichText>
          )}
        </>
      )}
    </div>
  );
}
