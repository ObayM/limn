'use client';
import { useMemo } from 'react';
import { Check, X } from 'lucide-react';
import RichText from '../RichText';
import { useT } from '@/components/i18n/LocaleProvider';
import { hashStr, shuffledOrder } from './shuffle';

const BOX = {
  idle: 'border-neutral-200 bg-card text-neutral-800 hover:border-primary-300',
  picked: 'border-primary-500 bg-primary-50 text-neutral-900',
  right: 'border-success-500 bg-success-50 text-success-700',
  wrong: 'border-danger-600 bg-danger-50 text-danger-600',
  dim: 'border-neutral-200 bg-card text-neutral-800 opacity-50',
};

const DOT = {
  idle: 'border-[1.5px] border-neutral-300',
  picked: 'border-[6.5px] border-primary-500',
  right: 'border-[6.5px] border-success-500',
  wrong: 'border-[6.5px] border-danger-600',
  dim: 'border-[1.5px] border-neutral-300',
};

export default function QuizExercise({ slide, value, checked, onChange, revealAnswer = true }) {
  const t = useT();
  const ex = slide.exercise;
  const selected = value;
  const order = useMemo(
    () =>
      shuffledOrder(
        ex.options.length,
        hashStr(ex.prompt + ex.options.map((o) => o.text).join('|'))
      ),
    [ex]
  );

  return (
    <div className="flex flex-col">
      <RichText className="read scroll-quiet mb-4 block font-semibold leading-[calc(1.75*var(--lead))] text-neutral-900">
        {ex.prompt}
      </RichText>

      <div
        className="grid grid-cols-1 gap-2.5"
        role="radiogroup"
        aria-label={t('exercise.answerChoices')}
      >
        {order.map((idx) => {
          const option = ex.options[idx];
          const isSelected = selected === idx;
          const isCorrect = revealAnswer && idx === ex.correct;
          const state = !checked
            ? isSelected
              ? 'picked'
              : 'idle'
            : isCorrect
              ? 'right'
              : isSelected
                ? 'wrong'
                : 'dim';

          return (
            <div key={idx} className="min-w-0">
              <button
                role="radio"
                aria-checked={isSelected}
                disabled={checked}
                onClick={() => !checked && onChange(idx)}
                className={`flex min-h-[60px] w-full items-center gap-3.5 rounded-xl border-[1.5px] px-[18px] py-3 text-start transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-500 disabled:cursor-default ${BOX[state]}`}
              >
                <span
                  aria-hidden="true"
                  className={`h-[22px] w-[22px] shrink-0 rounded-full bg-card ${DOT[state]}`}
                />
                <RichText className="read scroll-quiet flex-1 leading-normal">
                  {option.text}
                </RichText>
                <span
                  className="grid h-[22px] w-[22px] shrink-0 place-items-center"
                  aria-hidden="true"
                >
                  {state === 'right' && <Check className="h-5 w-5" strokeWidth={3} />}
                  {state === 'wrong' && <X className="h-5 w-5" strokeWidth={3} />}
                </span>
              </button>
              {state === 'wrong' && option.why && (
                <RichText className="read-md block px-1.5 pt-2 text-danger-600">
                  {option.why}
                </RichText>
              )}
            </div>
          );
        })}
      </div>

      {checked && revealAnswer && ex.explanation && (
        <RichText
          className="read-md scroll-quiet mt-3.5 block rounded-xl bg-neutral-50 px-5 py-4 text-neutral-800"
          fullFractions
        >
          {ex.explanation}
        </RichText>
      )}
    </div>
  );
}
