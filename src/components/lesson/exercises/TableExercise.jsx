'use client';
import { useMemo, useRef, useState } from 'react';
import RichText from '../RichText';
import AnswerKeys from './AnswerKeys';
import { useMathNotation, useSceneText } from '@/engine/artex/context';
import { useT } from '@/components/i18n/LocaleProvider';
import { hashStr, seededShuffle } from './shuffle';
import { useTokenDrag, DragGhost } from './dnd';
import {
  bankLeft,
  blankAnswer,
  blankHit,
  blankWrongs,
  isWordBlank,
  putWord,
  tableBlanks,
  tableMissHit,
  wrongTarget,
} from '@/engine/checks/table';

const UNIT_VECTORS = ['$\\hat{i}$', '$\\hat{j}$', '$\\hat{k}$'];

const WORD_CELL = {
  empty: 'border-dashed border-neutral-300 bg-card',
  open: 'border-primary-500 bg-primary-50',
  placed: 'border-primary-500 bg-card text-neutral-900',
  right: 'border-success-500 bg-success-50 text-success-700',
  wrong: 'border-danger-600 bg-danger-50 text-danger-700',
};

export default function TableExercise({ slide, value, checked, onChange, revealAnswer = true }) {
  const t = useT();
  const ex = slide.exercise;
  const sceneText = useSceneText();
  const arabic = useMathNotation() === 'ar';
  const field = useRef(null);
  const blanks = tableBlanks(ex);
  const totalBlanks = blanks.length;
  const v = Array.isArray(value) ? value : new Array(totalBlanks).fill('');
  const correctCount = v.filter((s, i) => {
    const b = blanks[i];
    return b && s !== '' && blankHit(ex, s, blankAnswer(b));
  }).length;
  const whys = checked
    ? [
        ...blanks.flatMap(
          (b, i) =>
            blankWrongs(b).find((w) => w.why && blankHit(ex, v[i], wrongTarget(w)))?.why ?? []
        ),
        ...(ex.misses ?? []).filter(tableMissHit(ex, v)).map((m) => m.why),
      ]
    : [];
  const order = useMemo(
    () => (ex.bank ? seededShuffle(ex.bank, hashStr(ex.bank.join('|'))) : []),
    [ex.bank]
  );
  const [pick, setPick] = useState(null);
  const picked = pick?.slideId === slide.id && !checked ? pick.word : null;
  const choose = (word) => setPick(word == null ? null : { slideId: slide.id, word });

  const setBlank = (idx, text) => {
    const next = [...v];
    next[idx] = text;
    onChange(next);
  };

  const put = (idx, word) => {
    if (checked) return;
    onChange(putWord(ex, v, idx, word));
    choose(null);
  };
  const { drag, sourceProps } = useTokenDrag((word, key) => put(Number(key), word));
  const left = bankLeft(ex, v);
  const tray = order
    .filter((word, i) => order.indexOf(word) === i)
    .flatMap((word) => {
      const n = left.filter((w) => w === word).length;
      return n ? [{ word, n }] : [];
    });
  const tapChip = (word) => !checked && choose(picked === word ? null : word);
  const tapWordCell = (idx) => {
    if (checked) return;
    if (picked != null) return put(idx, picked);
    if (!v[idx]) return;
    choose(v[idx]);
    setBlank(idx, '');
  };

  const wordCell = (idx) => {
    const filled = v[idx] ?? '';
    const answer = blanks[idx].answerText;
    const state = checked
      ? filled === ''
        ? 'empty'
        : filled === answer
          ? 'right'
          : 'wrong'
      : filled
        ? 'placed'
        : picked != null
          ? 'open'
          : 'empty';
    const fix = state === 'wrong' && revealAnswer;
    return (
      <span
        role="button"
        tabIndex={checked ? -1 : 0}
        aria-label={
          filled
            ? t('exercise.tableCellHolds', { n: idx + 1, word: filled })
            : t('exercise.tableCell', { n: idx + 1 })
        }
        aria-disabled={checked || undefined}
        data-word-blank={idx}
        data-drop-key={String(idx)}
        onClick={() => tapWordCell(idx)}
        onKeyDown={(e) => {
          if (e.key !== 'Enter' && e.key !== ' ') return;
          e.preventDefault();
          tapWordCell(idx);
        }}
        className={`tap-target-h inline-flex min-h-9 min-w-24 flex-col items-center justify-center rounded-lg border-[1.5px] px-3 py-1 text-center leading-snug outline-none transition-colors ${WORD_CELL[state]} ${checked ? '' : 'cursor-pointer'}`}
      >
        {fix && (
          <s className="text-xs opacity-80">
            <RichText>{filled}</RichText>
          </s>
        )}
        {(fix || filled) && (
          <span className={fix ? 'text-success-700' : undefined}>
            <RichText>{fix ? answer : filled}</RichText>
          </span>
        )}
      </span>
    );
  };

  const blankInput = (idx, label) => {
    if (isWordBlank(blanks[idx])) return wordCell(idx);
    const filled = v[idx] ?? '';
    const isCorrect = checked && filled !== '' && blankHit(ex, filled, blanks[idx].answer);
    const isWrong = checked && filled !== '' && !isCorrect;
    let cls = 'border-neutral-300 focus:border-primary-500';
    if (isCorrect) cls = 'border-success-500 bg-success-50 text-success-700';
    if (isWrong) cls = 'border-danger-600 bg-danger-50 text-danger-700';
    return (
      <input
        type="text"
        inputMode="decimal"
        dir="ltr"
        value={filled}
        disabled={checked}
        data-blank={idx}
        aria-label={label}
        onFocus={(e) => (field.current = e.target)}
        onChange={(e) => setBlank(idx, e.target.value)}
        className={`tap-target-h w-16 rounded-lg border-[1.5px] px-2 py-1 text-center font-mono font-semibold outline-none transition-colors ${cls}`}
      />
    );
  };

  let blankIdx = -1;

  const vectorRow = () => (
    <div
      dir={arabic ? 'rtl' : 'ltr'}
      data-vector
      className="read-md flex flex-wrap items-center gap-x-2 gap-y-3 text-neutral-900"
    >
      {ex.vector === 'tuple' && <span>(</span>}
      {ex.rows[0].map((cell, c) => {
        let sep = c > 0 && (ex.vector === 'tuple' ? (arabic ? '،' : ',') : '+');
        let shown = null;
        if (cell.blank) {
          blankIdx++;
          shown = blankInput(blankIdx, t('exercise.component', { n: c + 1 }));
        } else {
          const minus = ex.vector === 'ijk' && c > 0 && cell.value < 0;
          if (minus) sep = '−';
          shown = <span>{sceneText(String(minus ? -cell.value : cell.value))}</span>;
        }
        return (
          <span key={c} className="flex items-center gap-x-2">
            {sep && <span>{sep}</span>}
            <span className="flex items-center gap-x-1">
              {shown}
              {ex.vector === 'ijk' && <RichText>{UNIT_VECTORS[c]}</RichText>}
            </span>
          </span>
        );
      })}
      {ex.vector === 'tuple' && <span>)</span>}
    </div>
  );

  return (
    <div className="flex flex-col">
      <RichText className="read scroll-quiet mb-4 block font-semibold leading-[calc(1.75*var(--lead))] text-neutral-900">
        {ex.prompt}
      </RichText>

      {ex.vector ? (
        vectorRow()
      ) : (
        <div className="overflow-x-auto">
          <table className="border-collapse">
            {ex.header && (
              <thead>
                <tr>
                  {ex.rowLabels && (
                    <th className="border-b border-neutral-200 px-4 py-2 text-start text-sm font-medium text-neutral-500">
                      {ex.corner && <RichText>{ex.corner}</RichText>}
                    </th>
                  )}
                  {ex.header.map((h, i) => (
                    <th
                      key={i}
                      className="border-b border-neutral-200 px-4 py-2 text-start text-sm font-medium text-neutral-500"
                    >
                      <RichText>{h}</RichText>
                    </th>
                  ))}
                </tr>
              </thead>
            )}
            <tbody>
              {ex.rows.map((row, r) => (
                <tr key={r}>
                  {ex.rowLabels && (
                    <th
                      scope="row"
                      className="border-b border-neutral-100 px-4 py-2 text-start text-sm font-medium text-neutral-500"
                    >
                      <RichText>{ex.rowLabels[r]}</RichText>
                    </th>
                  )}
                  {row.map((cell, c) => {
                    if ('text' in cell) {
                      return (
                        <td
                          key={c}
                          className="read-md border-b border-neutral-100 px-4 py-2 text-neutral-900"
                        >
                          <RichText>{cell.text}</RichText>
                        </td>
                      );
                    }
                    if (!cell.blank) {
                      return (
                        <td
                          key={c}
                          className="read-md border-b border-neutral-100 px-4 py-2 text-neutral-900"
                        >
                          {sceneText(String(cell.value))}
                        </td>
                      );
                    }
                    blankIdx++;
                    return (
                      <td key={c} className="px-4 py-2 border-b border-neutral-100">
                        {blankInput(blankIdx)}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {!checked && ex.bank && (
        <div
          role="group"
          aria-label={t('exercise.tableBank')}
          className="mt-4 flex flex-wrap gap-2"
        >
          {tray.map(({ word, n }) => (
            <button
              key={word}
              {...sourceProps(word)}
              onClick={() => tapChip(word)}
              aria-pressed={picked === word}
              data-chip={word}
              className={`read-md min-h-11 max-w-full rounded-full border-[1.5px] px-4 leading-normal text-neutral-900 transition-colors ${
                picked === word
                  ? 'border-primary-500 bg-primary-50 ring-4 ring-primary-500/20'
                  : 'border-neutral-300 bg-card hover:border-primary-300'
              }`}
            >
              <RichText className="scroll-quiet block">{word}</RichText>
              {n > 1 && <span className="ms-1.5 text-sm text-neutral-500">×{n}</span>}
            </button>
          ))}
        </div>
      )}

      {!checked && ex.bank && (
        <p className="read-sm mt-3 text-neutral-500">
          {picked != null ? t('exercise.tablePicked', { word: picked }) : t('exercise.tableHelp')}
        </p>
      )}

      {drag && (
        <DragGhost x={drag.x} y={drag.y}>
          <span className="read-md inline-flex items-center rounded-full border-[1.5px] border-primary-500 bg-card px-4 py-2 leading-normal text-neutral-900">
            <RichText>{drag.id}</RichText>
          </span>
        </DragGhost>
      )}

      {!checked && blanks.some((b) => !isWordBlank(b)) && (
        <AnswerKeys field={field} onType={(el, next) => setBlank(Number(el.dataset.blank), next)} />
      )}

      {checked && (
        <p className="mt-4 text-sm font-medium text-neutral-500">
          {t('exercise.tableScore', { right: correctCount, total: totalBlanks })}
        </p>
      )}

      {whys.map((why, i) => (
        <RichText key={i} className="read-md mt-2 block text-danger-600">
          {why}
        </RichText>
      ))}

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
