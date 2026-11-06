'use client';
import { useRef } from 'react';
import RichText from '../RichText';
import AnswerKeys from './AnswerKeys';
import { useMathNotation, useSceneText } from '@/engine/artex/context';
import { useT } from '@/components/i18n/LocaleProvider';
import { blankHit, tableBlanks } from '@/engine/checks/table';

const UNIT_VECTORS = ['$\\hat{i}$', '$\\hat{j}$', '$\\hat{k}$'];

// v2 table — a fill-in-the-blank function table. reads slide.exercise
// (prompt, header?, rows[][{value}|{blank,answer}], tolerance, explanation).
// value is a flat array of typed strings, one per blank cell in row-major
// order — matches `flatBlanks` in the checkable registry.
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
    return b && s !== '' && blankHit(ex, s, b.answer);
  }).length;
  const whys = checked
    ? blanks.flatMap(
        (b, i) => b.wrong?.find((w) => w.why && blankHit(ex, v[i], w.value))?.why ?? []
      )
    : [];

  const setBlank = (idx, text) => {
    const next = [...v];
    next[idx] = text;
    onChange(next);
  };

  const blankInput = (idx, label) => {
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

      {!checked && (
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
