'use client';
import { useT } from '@/components/i18n/LocaleProvider';
import { useControls } from './styles';

export type CircuitView = 'flat' | 'height';

export default function HeightToggle({
  view,
  onChange,
}: {
  view: CircuitView;
  onChange: (view: CircuitView) => void;
}) {
  const t = useT();
  const { row, name: title, focus, flat } = useControls();
  const name = t('scene.heightView');
  const options: CircuitView[] = ['flat', 'height'];
  return (
    <div className={row}>
      <span className={title}>{name}</span>
      <div
        className={
          flat
            ? 'look-options'
            : 'ms-auto flex flex-wrap gap-0.5 rounded-[10px] bg-neutral-100 p-[3px]'
        }
        role="radiogroup"
        aria-label={name}
      >
        {options.map((opt) => (
          <button
            key={opt}
            type="button"
            role="radio"
            aria-checked={opt === view}
            onClick={() => onChange(opt)}
            className={
              flat
                ? 'look-button'
                : `min-h-[34px] rounded-lg px-4 font-serif text-[1.1875rem] transition-colors ${focus} ${
                    opt === view
                      ? 'bg-primary-500 text-white'
                      : 'text-neutral-500 hover:text-neutral-900'
                  }`
            }
          >
            {t(opt === 'flat' ? 'scene.heightFlat' : 'scene.heightHeight')}
          </button>
        ))}
      </div>
    </div>
  );
}
