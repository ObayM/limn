'use client';
import { useMemo, useState } from 'react';
import { CheckCircle2, XCircle, RotateCcw } from 'lucide-react';
import RichText from '../RichText';
import { hashStr, seededShuffle } from './shuffle';
import { sortItems } from './index';
import { useTokenDrag, DragGhost } from './dnd';
import { useT } from '@/components/i18n/LocaleProvider';

export default function SortExercise({ slide, value, checked, onChange, revealAnswer = true }) {
  const t = useT();
  const ex = slide.exercise;
  const items = useMemo(() => sortItems(ex), [ex]);
  const placed =
    Array.isArray(value) && value.length === items.length
      ? value
      : new Array(items.length).fill(null);
  const [armed, setArmed] = useState(null);

  const order = useMemo(
    () =>
      seededShuffle(
        items.map((_, i) => i),
        hashStr(items.map((it) => it.text).join('|'))
      ),
    [items]
  );

  const tray = order.filter((i) => placed[i] == null);

  const put = (bin) => {
    if (checked || armed == null) return;
    const next = [...placed];
    next[armed] = bin;
    onChange(next);
    setArmed(null);
  };

  const pull = (i) => {
    if (checked) return;
    const next = [...placed];
    next[i] = null;
    onChange(next);
    setArmed(null);
  };

  const { drag, sourceProps, targetProps } = useTokenDrag((id, key) => {
    if (checked) return;
    const i = Number(id);
    const next = [...placed];
    next[i] = key === 'tray' ? null : Number(key);
    onChange(next);
    setArmed(null);
  });

  const chipClass = (i, inBin) => {
    if (checked && inBin) {
      return placed[i] === items[i].bin
        ? 'border-success-500 bg-success-50 text-success-700'
        : 'border-danger-600 bg-danger-50 text-danger-700';
    }
    if (armed === i) return 'border-primary-500 bg-primary-50';
    return 'border-neutral-300 bg-card hover:border-primary-300';
  };

  return (
    <div className="flex flex-col gap-6">
      {ex.prompt && (
        <RichText className="read scroll-quiet block text-center font-semibold leading-[calc(1.75*var(--lead))] text-neutral-900">
          {ex.prompt}
        </RichText>
      )}

      <div
        {...targetProps('tray')}
        className="flex flex-wrap justify-center gap-2 min-h-14"
        role="group"
        aria-label={t('exercise.itemsLeft')}
      >
        {tray.map((i) => (
          <button
            key={i}
            {...(checked ? {} : sourceProps(String(i)))}
            onClick={() => setArmed(armed === i ? null : i)}
            disabled={checked}
            aria-pressed={armed === i}
            className={`read-md min-h-12 max-w-full rounded-xl border-[1.5px] px-4 leading-normal text-neutral-900 transition-colors disabled:cursor-default ${chipClass(i, false)}`}
          >
            <RichText className="scroll-quiet block">{items[i].text}</RichText>
          </button>
        ))}
        {tray.length === 0 && !checked && (
          <p className="read-sm self-center text-neutral-500">Everything is sorted. Hit Check.</p>
        )}
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {ex.bins.map((bin, b) => {
          const mine = items.map((_, i) => i).filter((i) => placed[i] === b);
          const open = armed != null && !checked;
          return (
            <div
              key={b}
              {...targetProps(b)}
              onClick={() => put(b)}
              className={`rounded-xl border-[1.5px] p-3 flex flex-col gap-2 transition-colors ${
                open
                  ? 'border-primary-500 border-dashed bg-primary-50/40'
                  : 'border-neutral-200 bg-neutral-50/60'
              }`}
            >
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  put(b);
                }}
                disabled={checked}
                aria-label={t('exercise.binAria', { bin: bin.label, n: mine.length })}
                className="text-start text-sm font-medium text-neutral-500 disabled:cursor-default"
              >
                <RichText className="scroll-quiet block">{bin.label}</RichText>
              </button>
              <div className="flex flex-wrap gap-2 min-h-12">
                {mine.map((i) => (
                  <button
                    key={i}
                    {...(checked ? {} : sourceProps(String(i)))}
                    onClick={(e) => {
                      e.stopPropagation();
                      pull(i);
                    }}
                    disabled={checked}
                    aria-label={t('exercise.inBin', { item: items[i].text, bin: bin.label })}
                    className={`read-md flex min-h-10 max-w-full items-center gap-2 rounded-xl border-[1.5px] px-3 leading-normal text-neutral-900 transition-colors disabled:cursor-default ${chipClass(i, true)}`}
                  >
                    <RichText className="scroll-quiet block">{items[i].text}</RichText>
                    {checked &&
                      (placed[i] === items[i].bin ? (
                        <CheckCircle2 className="w-4 h-4 shrink-0 text-success-500" />
                      ) : (
                        <XCircle className="w-4 h-4 shrink-0 text-danger-500" />
                      ))}
                  </button>
                ))}
              </div>
            </div>
          );
        })}
      </div>

      <button
        onClick={() => onChange(new Array(items.length).fill(null))}
        disabled={checked || tray.length === items.length}
        className="tap-target-h flex items-center gap-2 mx-auto text-[0.9375rem] font-medium text-neutral-500 hover:text-neutral-900 transition-colors disabled:opacity-40"
      >
        <RotateCcw className="w-4 h-4" /> {t('exercise.startOver')}
      </button>

      {drag && (
        <DragGhost x={drag.x} y={drag.y}>
          <span className="read-md inline-flex min-h-12 items-center rounded-xl border-[1.5px] border-primary-500 bg-card px-4 leading-normal text-neutral-900">
            <RichText>{items[Number(drag.id)].text}</RichText>
          </span>
        </DragGhost>
      )}

      {checked && revealAnswer && ex.explanation && (
        <RichText
          className="read-md scroll-quiet block rounded-xl bg-neutral-50 px-5 py-4 text-center text-neutral-800"
          fullFractions
        >
          {ex.explanation}
        </RichText>
      )}
    </div>
  );
}
