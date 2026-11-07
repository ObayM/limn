'use client';
import { useEffect, useState } from 'react';
import { Check } from 'lucide-react';
import RichText from './RichText';
import { cued } from './reveal';
import { useT } from '@/components/i18n/LocaleProvider';

export const GOAL_STUCK_MS = 20_000;

const hintsOf = (goal) => goal.hints ?? (goal.hint ? [goal.hint] : []);

export default function GoalBanner({
  goals,
  goalsMet,
  onShowMe = () => {},
  stuckAfterMs = GOAL_STUCK_MS,
  reveal = undefined,
}) {
  const t = useT();
  const [stuck, setStuck] = useState(false);
  const [shown, setShown] = useState(() => (goals ?? []).map(() => 1));
  const [helped, setHelped] = useState(() => (goals ?? []).map(() => false));

  useEffect(() => {
    const id = setTimeout(() => setStuck(true), stuckAfterMs);
    return () => clearTimeout(id);
  }, [stuckAfterMs]);

  if (!goals || goals.length === 0) return null;

  const more = (i) => setShown((s) => s.map((n, j) => (j === i ? n + 1 : n)));
  const showMe = (i) => {
    setHelped((h) => h.map((v, j) => v || j === i));
    onShowMe(i);
  };

  const link =
    'tap-target-h text-[0.9375rem] font-medium text-primary-500 underline-offset-4 hover:text-primary-600 hover:underline';

  return (
    <div className={cued('flex flex-col gap-3', reveal)}>
      {goals.map((goal, i) => {
        const met = !!goalsMet?.[i];
        const hints = hintsOf(goal);
        const visible = hints.slice(0, shown[i]);
        const canShowMe = goal.showme && !helped[i] && shown[i] >= hints.length;
        return (
          <div
            key={i}
            className={`flex items-start gap-3 rounded-xl px-5 py-4 transition-colors ${
              met ? 'bg-success-50' : 'bg-neutral-50'
            }`}
          >
            <span
              aria-hidden="true"
              className={`mt-[3px] grid h-[22px] w-[22px] shrink-0 place-items-center rounded-full border-[1.5px] text-white ${
                met ? 'border-success-500 bg-success-500' : 'border-neutral-300 bg-card'
              }`}
            >
              {met && <Check className="h-[13px] w-[13px]" strokeWidth={3} />}
            </span>
            <div className="flex min-w-0 flex-1 flex-col gap-1.5">
              <RichText
                className={`scroll-quiet block font-medium leading-7 ${met ? 'text-success-700' : 'text-neutral-900'}`}
              >
                {goal.prompt}
              </RichText>
              {met && helped[i] && (
                <p className="text-sm font-medium text-success-700">{t('goal.helped')}</p>
              )}
              {!met && stuck && (
                <div className="animate-fade-in-up flex flex-col items-start gap-1.5">
                  {visible.map((hint, h) => (
                    <RichText key={h} className="read-md scroll-quiet block text-neutral-800">
                      {hint}
                    </RichText>
                  ))}
                  <div className="flex flex-wrap gap-x-[18px]">
                    {shown[i] < hints.length && (
                      <button onClick={() => more(i)} className={link}>
                        {t('exercise.anotherHint')}
                      </button>
                    )}
                    {canShowMe && (
                      <button onClick={() => showMe(i)} className={link}>
                        {t('goal.showMe')}
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}
