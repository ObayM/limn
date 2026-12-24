'use client';
import { useScene } from '@/engine/runtime/SceneProvider';
import { useSceneText } from '@/engine/artex/context';
import { useControls } from './styles';

type PickerControl = { as: 'picker'; bind: string; label?: string; labels?: string[] };

export default function Picker({ control }: { control: PickerControl }) {
  const sceneText = useSceneText();
  const { scope, set, ir } = useScene();
  const { row, name: title, focus, flat } = useControls();
  const def = ir.state[control.bind];
  const options = def?.type === 'enum' ? def.options : [];
  const current = scope[control.bind];
  const name = control.label || control.bind;

  return (
    <div className={row}>
      <span className={title}>{sceneText(name)}</span>
      <div
        className={
          flat
            ? 'look-options'
            : 'ms-auto flex flex-wrap gap-0.5 rounded-[10px] bg-neutral-100 p-[3px]'
        }
        role="radiogroup"
        aria-label={name}
      >
        {options.map((opt, i) => (
          <button
            key={opt}
            type="button"
            role="radio"
            aria-checked={opt === current}
            onClick={() => set(control.bind, opt)}
            className={
              flat
                ? 'look-button'
                : `min-h-[34px] rounded-lg px-4 font-serif text-[1.1875rem] transition-colors ${focus} ${
                    opt === current
                      ? 'bg-primary-500 text-white'
                      : 'text-neutral-500 hover:text-neutral-900'
                  }`
            }
          >
            {sceneText(control.labels?.[i] ?? opt)}
          </button>
        ))}
      </div>
    </div>
  );
}
