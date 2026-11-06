'use client';
import { Check, X } from 'lucide-react';
import RichText from '../RichText';
import MoleculeFigure from './MoleculeFigure';
import { useT } from '@/components/i18n/LocaleProvider';
import { wrongNameHit } from '@/engine/checks/name';

export default function NameExercise({
  slide,
  value,
  checked,
  correct,
  onChange,
  revealAnswer = true,
}) {
  const t = useT();
  const ex = slide.exercise;
  const text = typeof value === 'string' ? value : '';
  const hit = wrongNameHit(ex, text);
  const why = ex.wrong?.find((w) => w.why && hit(w))?.why;
  const dir = ex.lang === 'ar' ? 'rtl' : 'ltr';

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

      <MoleculeFigure smiles={ex.molecule} view={ex.view} label={ex.prompt} />

      <div
        dir={dir}
        className={`flex h-[60px] max-w-[26rem] items-center gap-2.5 rounded-xl border-[1.5px] px-[18px] transition-colors ${cls}`}
      >
        <input
          type="text"
          dir={dir}
          lang={ex.lang}
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          value={text}
          disabled={checked}
          onChange={(e) => onChange(e.target.value)}
          placeholder={t('exercise.yourAnswer')}
          aria-label={t('exercise.yourAnswer')}
          className="min-w-0 flex-1 bg-transparent text-lg font-semibold outline-none placeholder:font-serif placeholder:text-xl placeholder:font-normal placeholder:text-neutral-400"
        />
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

      {checked && !correct && (
        <p className="read-md mt-2 text-danger-600">
          {revealAnswer ? (
            <>
              {t('exercise.answerIs')} <span dir={dir}>{ex.answers[0]}</span>.
            </>
          ) : (
            t('exercise.notQuite')
          )}
        </p>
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
