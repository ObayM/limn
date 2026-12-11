'use client';
import { useState } from 'react';
import SlideView from '@/components/lesson/SlideView';
import { TermsProvider } from '@/components/lesson/Terms';
import { exercises } from '@/components/lesson/exercises';
import { instantiate, randomSeed } from '@/engine/runtime/variant';
import { evalGoals } from '@/engine/runtime/goals';
import type { Scope } from '@/engine/ir/types';
import type { LessonIR } from '@/engine/ir/lesson';
import { useT } from '@/components/i18n/LocaleProvider';
import { LimnRoot } from './root';

// a trimmed-down LessonPlayer for docs/cookbook/playground previews — slide
// nav if there's more than one slide, Check/Continue for the one exercise a
// slide can have, no progress bar/tutor/backend calls.
export default function MiniPlayer({ lesson }: { lesson: LessonIR }) {
  const t = useT();
  const [idx, setIdx] = useState(0);
  const [seed, setSeed] = useState(randomSeed);
  const slide = instantiate(lesson.slides[Math.min(idx, lesson.slides.length - 1)], seed);
  const checker = slide.exercise ? exercises[slide.exercise.kind] : null;
  const self = checker !== null && 'self' in checker;

  const [value, setValue] = useState<unknown>(() => (checker ? checker.initial(slide) : null));
  const [checked, setChecked] = useState(false);
  const [goalsState, setGoalsState] = useState<{ slideId: string | null; met: boolean[] }>({
    slideId: null,
    met: [],
  });

  const valueKey = `${idx}:${slide.id}:${slide.exercise?.kind ?? ''}`;
  const [valueFor, setValueFor] = useState(valueKey);
  if (valueFor !== valueKey) {
    setValueFor(valueKey);
    setValue(checker ? checker.initial(slide) : null);
    setChecked(false);
  }

  const correct = checked && checker ? checker.check(slide, value) : null;
  const goalsMet =
    goalsState.slideId === slide.id ? goalsState.met : (slide.goals ?? []).map(() => false);

  const handleScopeChange = (scope: Scope) => {
    if (!slide.goals?.length) return;
    setGoalsState((prev) => {
      const prevMet = prev.slideId === slide.id ? prev.met : [];
      return { slideId: slide.id, met: evalGoals(slide.goals!, prevMet, scope) };
    });
  };

  return (
    <LimnRoot className="mini-player">
      {lesson.slides.length > 1 && (
        <div className="mini-player-tabs">
          {lesson.slides.map((s, i) => (
            <button
              key={s.id}
              className={`mini-player-tab ${i === idx ? 'active' : ''} ${s.hidden ? 'detour' : ''}`}
              onClick={() => setIdx(i)}
              title={s.hidden ? `${s.id}: detour, off the main path` : s.title}
            >
              {s.hidden ? '↳' : i + 1}
            </button>
          ))}
        </div>
      )}

      <TermsProvider terms={lesson.terms}>
        <SlideView
          key={slide.id}
          slide={slide}
          value={value}
          checked={checked}
          correct={correct}
          onChange={(v: unknown) => {
            setValue(v);
            setChecked(Boolean(self && checker?.isComplete(slide, v)));
          }}
          goalsMet={goalsMet}
          onScopeChange={handleScopeChange}
        />
      </TermsProvider>

      {checker && (
        <div className="mini-player-actions">
          {!checked ? (
            !self && (
              <button
                className="mini-player-check"
                disabled={!checker.isComplete(slide, value)}
                onClick={() => setChecked(true)}
              >
                {t('exercise.check')}
              </button>
            )
          ) : (
            <button
              className="mini-player-check"
              onClick={() => {
                setChecked(false);
                setSeed(randomSeed());
              }}
            >
              {t('exercise.tryAgain')}
            </button>
          )}
        </div>
      )}
    </LimnRoot>
  );
}
