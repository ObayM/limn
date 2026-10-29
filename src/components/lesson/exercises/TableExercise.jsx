'use client';
import { useRef } from 'react';
import RichText from '../RichText';
import AnswerKeys from './AnswerKeys';
import { useSceneText } from '@/engine/artex/context';
import { useT } from '@/components/i18n/LocaleProvider';
import { parseNumber } from './answers';

// v2 table — a fill-in-the-blank function table. reads slide.exercise
// (prompt, header?, rows[][{value}|{blank,answer}], tolerance, explanation).
// value is a flat array of typed strings, one per blank cell in row-major
// order — matches `flatBlanks` in the checkable registry.
export default function TableExercise({ slide, value, checked, onChange, revealAnswer = true }) {
  const t = useT();
  const ex = slide.exercise;
  const sceneText = useSceneText();
  const field = useRef(null);
  const totalBlanks = ex.rows.reduce((n, row) => n + row.filter((c) => c.blank).length, 0);
  const v = Array.isArray(value) ? value : new Array(totalBlanks).fill('');
  const correctCount = v.filter((s, i) => {
    const b = ex.rows.flat().filter((c) => c.blank)[i];
    return b && s !== '' && Math.abs(parseNumber(s) - b.answer) <= ex.tolerance;
  }).length;

  const setBlank = (idx, text) => {
    const next = [...v];
    next[idx] = text;
    onChange(next);
  };

  let blankIdx = -1;

  return (
    <div className="flex flex-col">
      <RichText className="read mb-4 block font-semibold leading-[calc(1.75*var(--lead))] text-neutral-900">
        {ex.prompt}
      </RichText>

      <div className="overflow-x-auto">
        <table className="border-collapse">
          {ex.header && (
            <thead>
              <tr>
                {ex.rowLabels && <th />}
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
                  const idx = blankIdx;
                  const filled = v[idx] ?? '';
                  const isCorrect =
                    checked &&
                    filled !== '' &&
                    Math.abs(parseNumber(filled) - cell.answer) <= ex.tolerance;
                  const isWrong = checked && filled !== '' && !isCorrect;
                  let cls = 'border-neutral-300 focus:border-primary-500';
                  if (isCorrect) cls = 'border-success-500 bg-success-50 text-success-700';
                  if (isWrong) cls = 'border-danger-600 bg-danger-50 text-danger-700';
                  return (
                    <td key={c} className="px-4 py-2 border-b border-neutral-100">
                      <input
                        type="text"
                        inputMode="decimal"
                        dir="ltr"
                        value={filled}
                        disabled={checked}
                        data-blank={idx}
                        onFocus={(e) => (field.current = e.target)}
                        onChange={(e) => setBlank(idx, e.target.value)}
                        className={`tap-target-h w-16 rounded-lg border-[1.5px] px-2 py-1 text-center font-mono font-semibold outline-none transition-colors ${cls}`}
                      />
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {!checked && (
        <AnswerKeys field={field} onType={(el, next) => setBlank(Number(el.dataset.blank), next)} />
      )}

      {checked && (
        <p className="mt-4 text-sm font-medium text-neutral-500">
          {t('exercise.tableScore', { right: correctCount, total: totalBlanks })}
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
