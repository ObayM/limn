'use client';
import { useRef } from 'react';
import { Check, X } from 'lucide-react';
import RichText from '../RichText';
import AnswerKeys from './AnswerKeys';
import { useT } from '@/components/i18n/LocaleProvider';
import { formatAnswer } from './answers';
import { exprNames, leftoverExpr, wrongHit } from '@/engine/checks/expression';

export default function NumericExercise({
  slide,
  value,
  checked,
  correct,
  onChange,
  revealAnswer = true,
}) {
  const t = useT();
  const field = useRef(null);
  const ex = slide.exercise;
  const text = typeof value === 'string' ? value : '';
  const hit = wrongHit(ex, text);
  const why = ex.wrong?.find((w) => w.why && hit(w))?.why;
  const leftover = leftoverExpr(text, ex.unit);

  const cls = !checked
    ? 'border-neutral-300 bg-card focus-within:border-primary-500'
    : correct
      ? 'border-success-500 bg-success-50 text-success-700'
      : 'border-danger-600 bg-danger-50 text-danger-600';

  return (
    <div className="flex flex-col">
      <RichText className="read scroll-quiet mb-4 block font-semibold leading-[calc(1.75*var(--lead))] text-neutral-900">
        {ex.prompt}
      </RichText>

      <div
        dir="ltr"
        className={`flex h-[60px] max-w-[22rem] items-center gap-2.5 rounded-xl border-[1.5px] px-[18px] transition-colors ${cls}`}
      >
        <input
          ref={field}
          type="text"
          inputMode={ex.wrong?.some((w) => w.expr) ? 'text' : 'decimal'}
          autoCapitalize="none"
          autoCorrect="off"
          value={text}
          disabled={checked}
          onChange={(e) => onChange(e.target.value)}
          placeholder={t('exercise.yourAnswer')}
          aria-label={t('exercise.yourAnswer')}
          className="min-w-0 flex-1 bg-transparent font-mono text-lg font-semibold outline-none placeholder:font-serif placeholder:text-xl placeholder:font-normal placeholder:text-neutral-400"
        />
        {ex.unit && <span className="font-mono text-[0.9375rem] text-neutral-500">{ex.unit}</span>}
        {checked && (
          <span className="grid h-[22px] w-[22px] shrink-0 place-items-center" aria-hidden="true">
            {correct ? (
              <Check className="h-5 w-5" strokeWidth={3} />
            ) : (
              <X className="h-5 w-5" strokeWidth={3} />
            )}
          </span>
        )}
      </div>

      {!checked && <AnswerKeys field={field} onType={(_, next) => onChange(next)} />}

      {checked && !correct && (
        <p className="read-md mt-2 text-danger-600">
          {revealAnswer ? (
            <>
              {t('exercise.answerIs')}{' '}
              <span dir="ltr">
                {formatAnswer(ex.answers[0], ex.tolerance, ex.relTolerance)}
                {ex.unit ? ` ${ex.unit}` : ''}
              </span>
              .
            </>
          ) : (
            t('exercise.notQuite')
          )}
        </p>
      )}

      {checked && !correct && why && (
        <RichText className="read-md mt-2 block text-danger-600">{why}</RichText>
      )}

      {checked && !correct && !why && leftover && (
        <p className="read-md mt-2 text-danger-600">
          {t('exercise.leftover', { name: [...exprNames(leftover)][0] })}
        </p>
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
