'use client';
import { useMemo } from 'react';
import { ArrowDown, CheckCircle2 } from 'lucide-react';
import RichText from '../RichText';
import { useT } from '@/components/i18n/LocaleProvider';
import { useMathNotation } from '@/engine/artex/context';
import { hashStr, shuffledOrder } from './shuffle';

export default function MovesExercise({ slide, value, checked, onChange, revealAnswer = true }) {
  const flow = useMathNotation() === 'ar' ? undefined : 'ltr';
  const t = useT();
  const ex = slide.exercise;
  const picks = Array.isArray(value) ? value : ex.steps.map(() => []);
  const at = ex.steps.findIndex((st, i) => picks[i]?.at(-1) !== st.correct);
  const current = at === -1 ? ex.steps.length : at;
  const orders = useMemo(
    () =>
      ex.steps.map((st) =>
        shuffledOrder(
          st.options.length,
          hashStr(st.result + st.options.map((o) => o.text).join('|'))
        )
      ),
    [ex]
  );
  const clean = picks.every((p) => p.length === 1);

  const pick = (i) => {
    if (checked || current >= ex.steps.length) return;
    const next = picks.map((p) => [...p]);
    next[current] = [...(next[current] ?? []), i];
    onChange(next);
  };

  const step = ex.steps[current];
  const lastWrong = step && picks[current]?.length ? step.options[picks[current].at(-1)] : null;

  return (
    <div className="flex flex-col">
      <RichText className="read scroll-quiet mb-4 block font-semibold leading-[calc(1.75*var(--lead))] text-neutral-900">
        {ex.prompt}
      </RichText>

      <div className="flex flex-col items-start gap-2" dir={flow}>
        <RichText className="read scroll-quiet block rounded-xl bg-neutral-50 px-4 py-1 leading-normal text-neutral-900">
          {ex.start}
        </RichText>
        {ex.steps.slice(0, current).map((st, i) => (
          <div key={i} className="animate-fade-in-up flex max-w-full flex-col items-start gap-2">
            <span className="flex items-center gap-2 ps-3 text-sm font-medium text-success-700">
              <ArrowDown className="h-4 w-4" />
              <RichText>{st.options[st.correct].text}</RichText>
            </span>
            <RichText className="read scroll-quiet block rounded-xl bg-neutral-50 px-4 py-1 leading-normal text-neutral-900">
              {st.result}
            </RichText>
          </div>
        ))}
      </div>

      {step && (
        <div className="mt-5">
          <p className="mb-3 text-sm font-medium text-neutral-500">{t('exercise.nextMove')}</p>
          <div
            className="grid grid-cols-1 gap-2"
            role="group"
            aria-label={t('exercise.movesChoices')}
          >
            {orders[current].map((i) => {
              const tried = picks[current]?.includes(i);
              return (
                <button
                  key={i}
                  onClick={() => pick(i)}
                  disabled={checked || tried}
                  className={`read-md w-full rounded-xl border-[1.5px] p-4 text-start leading-normal transition-colors disabled:cursor-default ${
                    tried
                      ? 'border-danger-600 bg-danger-50 text-danger-600'
                      : 'border-neutral-200 bg-card text-neutral-700 hover:border-primary-300 hover:bg-primary-50'
                  }`}
                >
                  <RichText className="scroll-quiet block">{step.options[i].text}</RichText>
                </button>
              );
            })}
          </div>
          {lastWrong?.then && (
            <RichText className="read-md mt-3 block rounded-xl bg-danger-50 px-4 py-2 leading-normal text-danger-700">
              {lastWrong.then}
            </RichText>
          )}
          {lastWrong?.why && (
            <RichText className="read-md mt-2 block px-1.5 text-danger-600">
              {lastWrong.why}
            </RichText>
          )}
        </div>
      )}

      {!step && (
        <p className="mt-4 flex items-center gap-2 text-sm font-medium text-neutral-800">
          <CheckCircle2 className="h-5 w-5 text-success-500" />
          {clean ? t('exercise.movesClean') : t('exercise.movesMissed')}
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
