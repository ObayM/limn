'use client';
import { useMemo } from 'react';
import { RotateCcw } from 'lucide-react';
import RichText from '../RichText';
import { useTokenDrag, DragGhost } from './dnd';
import { useT } from '@/components/i18n/LocaleProvider';
import { hashStr, shuffledOrder } from './shuffle';
import { useMathNotation } from '@/engine/artex/context';

const isFormula = (seg) =>
  'slot' in seg || !/[\u0600-\u06FF]/.test(seg.text.replace(/\$[^$]*\$/g, ''));

export default function BuildExercise({
  slide,
  value = [],
  checked,
  correct,
  onChange,
  revealAnswer = true,
}) {
  const t = useT();
  const notation = useMathNotation();
  const ex = slide.exercise;
  const placed = Array.isArray(value) ? value : [];
  const misses = (ex.misses ?? []).filter((m) => placed.includes(m.token));
  const bank = useMemo(
    () =>
      shuffledOrder(ex.bank.length, hashStr(ex.bank.map((tok) => tok.id).join('|'))).map(
        (i) => ex.bank[i]
      ),
    [ex]
  );
  const labelOf = (id) => ex.bank.find((t) => t.id === id)?.label ?? id;
  const usedCount = (id) => placed.filter((p) => p === id).length;

  const place = (id) => {
    if (placed.length >= ex.slots) return;
    if (!ex.reusable && usedCount(id) > 0) return;
    onChange([...placed, id]);
  };
  const removeAt = (i) => onChange(placed.filter((_, idx) => idx !== i));

  const insertAt = (id, at) => {
    if (placed.length >= ex.slots) return;
    if (!ex.reusable && usedCount(id) > 0) return;
    const next = [...placed];
    next.splice(Math.min(at, next.length), 0, id);
    onChange(next);
  };

  const moveTo = (from, at) => {
    const next = [...placed];
    const [tok] = next.splice(from, 1);
    next.splice(Math.min(at, next.length), 0, tok);
    onChange(next);
  };

  const { drag, sourceProps, targetProps } = useTokenDrag((id, key) => {
    if (checked) return;
    const from = id.startsWith('slot:') ? Number(id.slice(5)) : null;
    if (key === 'bank') {
      if (from !== null) removeAt(from);
      return;
    }
    if (!key.startsWith('slot:')) return;
    const at = Number(key.slice(5));
    if (from !== null) moveTo(from, at);
    else insertAt(id.slice(5), at);
  });

  const dragLabel =
    drag &&
    labelOf(drag.id.startsWith('slot:') ? placed[Number(drag.id.slice(5))] : drag.id.slice(5));

  const slotClass = (i) => {
    const filled = placed[i] != null;
    if (checked && filled)
      return correct ? 'border-success-500 bg-success-50' : 'border-danger-600 bg-danger-50';
    if (filled) return 'border-primary-300 bg-card';
    return 'border-dashed border-neutral-300';
  };

  const slotLabel = (i) =>
    t(placed[i] != null ? 'exercise.slotFilled' : 'exercise.slotEmpty', { n: i + 1 });

  const renderTemplate = () => {
    let slotIndex = -1;
    return (
      <div
        dir={notation === 'latin' && ex.template.every(isFormula) ? 'ltr' : undefined}
        className="read mx-auto flex w-fit flex-wrap items-baseline gap-y-3 leading-[2] text-neutral-900 max-md:w-full max-md:justify-center"
      >
        {ex.template.map((seg, i) => {
          if (!('slot' in seg)) {
            return (
              <RichText key={i} className="whitespace-pre-wrap">
                {seg.text}
              </RichText>
            );
          }
          slotIndex += 1;
          const at = slotIndex;
          const filled = placed[at] != null;
          return (
            <button
              key={i}
              {...targetProps(`slot:${at}`)}
              {...(filled && !checked ? sourceProps(`slot:${at}`) : {})}
              onClick={() => filled && removeAt(at)}
              disabled={checked || !filled}
              aria-label={slotLabel(at)}
              className={`mx-1 inline-flex min-h-11 py-1 min-w-16 items-center justify-center rounded-xl border-[1.5px] px-3 align-baseline text-neutral-900 transition-colors disabled:cursor-default max-md:min-w-12 max-md:px-2 max-md:mx-0.5 ${slotClass(at)}`}
            >
              {filled && <RichText>{labelOf(placed[at])}</RichText>}
            </button>
          );
        })}
      </div>
    );
  };

  const renderSlotRow = () => (
    <div className="flex flex-wrap justify-center gap-2 bg-neutral-50 border border-neutral-200 rounded-xl p-4 min-w-[200px] max-md:min-w-0 max-md:p-3">
      {Array.from({ length: ex.slots }).map((_, i) => {
        const filled = placed[i] != null;
        return (
          <button
            key={i}
            {...targetProps(`slot:${i}`)}
            {...(filled && !checked ? sourceProps(`slot:${i}`) : {})}
            onClick={() => filled && removeAt(i)}
            disabled={checked || !filled}
            aria-label={slotLabel(i)}
            className={`read-md flex min-h-12 py-1 min-w-12 items-center justify-center rounded-xl border-[1.5px] px-2 leading-normal text-neutral-900 transition-colors disabled:cursor-default ${slotClass(i)}`}
          >
            {filled && <RichText>{labelOf(placed[i])}</RichText>}
          </button>
        );
      })}
    </div>
  );

  return (
    <div className="flex flex-col items-center gap-6">
      {ex.prompt && (
        <RichText className="read scroll-quiet block text-center font-semibold leading-[calc(1.75*var(--lead))] text-neutral-900">
          {ex.prompt}
        </RichText>
      )}

      {ex.template ? renderTemplate() : renderSlotRow()}

      <div
        {...targetProps('bank')}
        className="flex flex-wrap justify-center gap-2"
        role="group"
        aria-label={t('exercise.tokenBank')}
      >
        {bank.map((tok) => {
          const isOp = tok.kind === 'operator';
          const disabled =
            checked || placed.length >= ex.slots || (!ex.reusable && usedCount(tok.id) > 0);
          return (
            <button
              key={tok.id}
              data-token={tok.id}
              {...(disabled ? {} : sourceProps(`bank:${tok.id}`))}
              onClick={() => place(tok.id)}
              disabled={disabled}
              className={`read-md flex items-center justify-center leading-normal transition-colors disabled:opacity-30 ${
                isOp
                  ? 'min-h-12 py-1 min-w-12 rounded-full border-[1.5px] border-neutral-300 px-2 text-neutral-800 hover:border-primary-300'
                  : 'min-h-12 py-1 min-w-12 rounded-xl border-[1.5px] border-neutral-300 bg-card px-3 text-neutral-900 hover:border-primary-300'
              }`}
            >
              <RichText>{tok.label}</RichText>
            </button>
          );
        })}
      </div>

      <button
        onClick={() => onChange([])}
        disabled={checked || placed.length === 0}
        className="tap-target-h flex items-center gap-2 text-[0.9375rem] font-medium text-neutral-500 hover:text-neutral-900 transition-colors disabled:opacity-40"
      >
        <RotateCcw className="w-4 h-4" /> {t('exercise.startOver')}
      </button>

      {drag && (
        <DragGhost x={drag.x} y={drag.y}>
          <span className="read-md inline-flex min-h-12 py-1 min-w-12 items-center justify-center rounded-xl border-[1.5px] border-primary-500 bg-card px-3 leading-normal text-neutral-900">
            <RichText>{dragLabel}</RichText>
          </span>
        </DragGhost>
      )}

      {checked && !correct && misses.length > 0 && (
        <div className="flex max-w-md flex-col gap-1 text-center">
          {misses.map((m) => (
            <RichText key={m.token} className="read-md block text-danger-600">
              {m.why}
            </RichText>
          ))}
        </div>
      )}

      {checked && revealAnswer && ex.explanation && (
        <RichText
          className="read-md block rounded-xl bg-neutral-50 px-5 py-4 text-center text-neutral-800"
          fullFractions
        >
          {ex.explanation}
        </RichText>
      )}
    </div>
  );
}
