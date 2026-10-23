'use client';
import { useT } from '@/components/i18n/LocaleProvider';

const KEYS = [
  { text: '-', label: '−', name: 'exercise.keyMinus' },
  { text: '/', label: '/', name: 'exercise.keyOver' },
  { text: '×10^', label: '×10ⁿ', name: 'exercise.keyPower' },
];

// the iphone decimal pad has no minus or slash. the pointerdown keeps focus,
// and so the pad, in the answer box
export default function AnswerKeys({ field, onType }) {
  const t = useT();

  const press = (text) => {
    const el = field.current;
    if (!el || el.disabled) return;
    const start = el.selectionStart ?? el.value.length;
    const end = el.selectionEnd ?? start;
    onType(el, el.value.slice(0, start) + text + el.value.slice(end));
    const caret = start + text.length;
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(caret, caret);
    });
  };

  return (
    <div
      dir="ltr"
      role="group"
      aria-label={t('exercise.answerKeys')}
      className="mt-2.5 hidden gap-2 pointer-coarse:flex"
    >
      {KEYS.map((key) => (
        <button
          key={key.text}
          type="button"
          aria-label={t(key.name)}
          onPointerDown={(e) => e.preventDefault()}
          onClick={() => press(key.text)}
          className="tap-target h-11 min-w-14 rounded-xl border border-neutral-200 bg-card px-3 font-mono text-lg font-semibold text-neutral-800 transition-colors duration-100 active:bg-neutral-100"
        >
          {key.label}
        </button>
      ))}
    </div>
  );
}
