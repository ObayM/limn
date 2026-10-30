'use client';
import { useState } from 'react';
import { Eye, Lightbulb } from 'lucide-react';
import RichText from './RichText';
import { useT } from '@/components/i18n/LocaleProvider';

const link =
  'tap-target-h flex items-center gap-2 text-[0.9375rem] font-medium text-neutral-500 transition-colors hover:text-neutral-900';

export default function HintLadder({
  hints,
  disabled = false,
  onReveal = () => {},
  onShowMe = undefined,
}) {
  const t = useT();
  const [shown, setShown] = useState(0);
  const [helped, setHelped] = useState(false);
  if (!hints?.length) return null;

  return (
    <div className="flex flex-col items-start gap-2">
      {hints.slice(0, shown).map((hint, i) => (
        <div
          key={i}
          className="animate-fade-in-up flex items-start gap-3 rounded-xl bg-warning-50 px-5 py-3.5"
        >
          <Lightbulb className="mt-1.5 h-5 w-5 shrink-0 text-warning-700" aria-hidden="true" />
          <RichText className="read-md text-neutral-900">{hint}</RichText>
        </div>
      ))}
      {shown < hints.length && !disabled && (
        <button
          onClick={() => {
            setShown(shown + 1);
            onReveal(shown + 1);
          }}
          className={link}
        >
          <Lightbulb className="h-[18px] w-[18px]" aria-hidden="true" />
          {shown === 0 ? t('exercise.hint') : t('exercise.anotherHint')}
        </button>
      )}
      {onShowMe && shown >= hints.length && !helped && !disabled && (
        <button
          onClick={() => {
            setHelped(true);
            onShowMe();
          }}
          className={link}
        >
          <Eye className="h-[18px] w-[18px]" aria-hidden="true" />
          {t('goal.showMe')}
        </button>
      )}
    </div>
  );
}
