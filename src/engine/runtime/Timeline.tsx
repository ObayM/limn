'use client';
import React, { useEffect, useRef, useState } from 'react';
import { Play, RotateCcw, ChevronLeft, Lightbulb } from 'lucide-react';
import { useScene } from './SceneProvider';
import { evalBool } from './eval';
import { foldTo } from './steps';
import { useLook } from '@/engine/look';
import { useT } from '@/components/i18n/LocaleProvider';
import RichText from '@/components/lesson/RichText';
import type { SceneIR } from '@/engine/ir/types';

type Player = Pick<ReturnType<typeof useScene>, 'setMany' | 'animate' | 'setAttention'>;

function playTo(ir: SceneIR, from: number, next: number, player: Player) {
  const steps = ir.timeline ?? [];
  const targetState = foldTo(ir, next);
  // the step between i-1 and i describes that transition in both directions,
  // so walking back undoes it with the same curve that played it
  const step = next > from ? steps[next] : steps[from];

  // a replay is a reset, not a rewind, so only single steps tween
  if (Math.abs(next - from) === 1 && step) {
    const nums: Record<string, number> = {};
    const rest: Record<string, number | boolean> = {};
    for (const k in targetState) {
      const v = targetState[k];
      if (typeof v === 'number') nums[k] = v;
      else rest[k] = v;
    }
    player.setMany(rest);
    player.animate(nums, step.duration, step.ease);
  } else {
    player.setMany(targetState);
  }
  const at = steps[next];
  player.setAttention({ indicate: at?.indicate, focus: at?.focus, surround: at?.surround });
}

function safeBool(e: unknown, scope: Record<string, unknown>): boolean {
  try {
    return evalBool(e as never, scope as never);
  } catch {
    return false;
  }
}

function StepHint({ hint }: { hint: string }) {
  const t = useT();
  const look = useLook();
  const [shown, setShown] = useState(false);
  if (shown)
    return <RichText className="block text-neutral-400 text-xs leading-relaxed">{hint}</RichText>;
  return (
    <button
      type="button"
      onClick={() => setShown(true)}
      className={
        look
          ? 'look-hint'
          : 'flex items-center gap-1 self-start text-xs font-semibold text-primary-500 hover:text-primary-600 transition-colors'
      }
    >
      <Lightbulb className="w-3.5 h-3.5" />
      {t('scene.hint')}
    </button>
  );
}

export default function Timeline({
  ir,
  onStepChange,
  step,
}: {
  ir: SceneIR;
  onStepChange?: (idx: number) => void;
  step?: number;
}) {
  const { scope, setMany, animate, setAttention } = useScene();
  const t = useT();
  const look = useLook();
  const steps = ir.timeline ?? [];
  const driven = step !== undefined;
  const [own, setOwn] = useState(0);
  const idx = step ?? own;
  const applied = useRef(idx);
  const mounted = useRef(false);
  const holding = steps[idx]?.wait;
  const waiting = idx < steps.length - 1 && Boolean(holding) && !safeBool(holding, scope);

  useEffect(() => {
    if (mounted.current) return;
    mounted.current = true;
    setMany(foldTo(ir, idx));
    const first = ir.timeline?.[idx];
    if (first?.indicate || first?.focus || first?.surround)
      setAttention({ indicate: first.indicate, focus: first.focus, surround: first.surround });
  }, [ir, idx, setMany, setAttention]);

  useEffect(() => {
    if (step === undefined || step === applied.current) return;
    playTo(ir, applied.current, step, { setMany, animate, setAttention });
    applied.current = step;
  }, [ir, step, setMany, animate, setAttention]);

  const goto = (target: number) => {
    const next = Math.max(0, Math.min(steps.length - 1, target));
    playTo(ir, idx, next, { setMany, animate, setAttention });
    setOwn(next);
    onStepChange?.(next);
  };

  if (!steps.length) return null;

  if (driven) {
    if (!steps.some((st) => st.narrate)) return null;
    return (
      <div className="grid border-t border-neutral-200 p-4">
        {steps.map(
          (st, i) =>
            st.narrate && (
              <RichText
                key={i}
                className={`read-md col-start-1 row-start-1 block text-neutral-800 ${i === idx ? 'animate-reveal' : 'invisible'}`}
              >
                {st.narrate}
              </RichText>
            )
        )}
      </div>
    );
  }

  const atLast = idx >= steps.length - 1;
  const current = steps[idx];

  return (
    <div className={look ? 'look-steps' : 'flex flex-col gap-3 border-t border-neutral-200 p-4'}>
      {current?.narrate && (
        <RichText
          key={`narrate-${idx}`}
          className="read-md block animate-fade-in-up text-neutral-800"
        >
          {current.narrate}
        </RichText>
      )}

      {current?.hint && <StepHint key={`hint-${idx}`} hint={current.hint} />}

      <div
        className={look ? 'look-player' : 'flex items-center gap-3 max-md:flex-wrap max-md:gap-y-2'}
      >
        <button
          type="button"
          onClick={() => goto(idx - 1)}
          disabled={idx === 0}
          data-icon={look ? '' : undefined}
          className={
            look
              ? 'look-button'
              : 'tap-target rounded-xl p-2 text-neutral-500 transition-colors hover:text-neutral-900 disabled:opacity-30 disabled:hover:text-neutral-500'
          }
          title={t('scene.prevStep')}
          aria-label={t('scene.prevStep')}
        >
          <ChevronLeft className="w-5 h-5" />
        </button>

        <button
          type="button"
          onClick={() => goto(atLast ? 0 : idx + 1)}
          disabled={waiting}
          data-primary={look ? '' : undefined}
          className={
            look
              ? 'look-button'
              : 'flex min-h-11 items-center gap-2 rounded-xl bg-primary-500 px-5 text-sm font-medium text-white transition-colors hover:bg-primary-600 disabled:bg-neutral-100 disabled:text-neutral-400'
          }
        >
          {atLast ? <RotateCcw className="w-4 h-4" /> : <Play className="w-4 h-4 fill-current" />}
          {atLast ? t('scene.replay') : t('scene.play')}
        </button>

        <div className={look ? 'look-dots' : 'flex gap-1.5 ml-1'}>
          {steps.map((_, i) => (
            <span
              key={i}
              data-past={look && i <= idx ? '' : undefined}
              className={
                look
                  ? undefined
                  : `w-2 h-2 rounded-full transition-colors ${i <= idx ? 'bg-primary-500' : 'bg-neutral-300'}`
              }
            />
          ))}
        </div>

        <span className={look ? 'look-count' : 'ml-auto text-xs font-mono text-neutral-400'}>
          {idx + 1}/{steps.length}
        </span>
      </div>
    </div>
  );
}
