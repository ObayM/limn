'use client';
import { useScene } from '@/engine/runtime/SceneProvider';
import { useSceneText } from '@/engine/artex/context';
import { useControls } from './styles';

type ToggleControl = { as: 'toggle'; bind: string; label?: string };

export default function Toggle({ control }: { control: ToggleControl }) {
  const sceneText = useSceneText();
  const { scope, set } = useScene();
  const { row, name, focus, flat } = useControls();
  const on = !!scope[control.bind];

  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={control.label || control.bind}
      onClick={() => set(control.bind, !on)}
      className={flat ? row : `${row} text-start ${focus}`}
    >
      <span className={flat ? name : `${name} flex-1`}>
        {sceneText(control.label || control.bind)}
      </span>
      <span
        className={
          flat
            ? 'look-switch'
            : `relative h-[26px] w-11 shrink-0 rounded-full transition-colors ${on ? 'bg-primary-500' : 'bg-neutral-300'}`
        }
      >
        <span
          className={
            flat
              ? undefined
              : `absolute left-[3px] top-[3px] h-5 w-5 rounded-full bg-white transition-transform ${on ? 'translate-x-[18px]' : ''}`
          }
        />
      </span>
    </button>
  );
}
