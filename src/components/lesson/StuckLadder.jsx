'use client';
import { useState } from 'react';
import { LifeBuoy, Sparkles } from 'lucide-react';
import { useT } from '@/components/i18n/LocaleProvider';
import Worked from './Worked';

const link =
  'tap-target-h flex items-center gap-2 text-[0.9375rem] font-medium text-neutral-500 transition-colors hover:text-neutral-900';

export default function StuckLadder({
  ladder,
  disabled = false,
  onStep = () => {},
  onAskTutor = undefined,
}) {
  const t = useT();
  const [shown, setShown] = useState(0);
  if (!ladder) return null;

  const climb = (n) => {
    setShown(n);
    onStep(n);
  };

  if (!shown) {
    if (disabled) return null;
    return (
      <button onClick={() => climb(1)} className={link}>
        <LifeBuoy className="h-[18px] w-[18px]" aria-hidden="true" />
        {t('exercise.stuck')}
      </button>
    );
  }

  return (
    <div className="animate-fade-in-up flex w-full flex-col items-start gap-2">
      <div className="w-full">
        <Worked worked={ladder} onStep={climb} />
      </div>
      {onAskTutor && shown >= ladder.steps.length && (
        <button onClick={onAskTutor} className={link}>
          <Sparkles className="h-[18px] w-[18px]" aria-hidden="true" />
          {t('exercise.stuckAsk')}
        </button>
      )}
    </div>
  );
}
