'use client';
import { useScene } from '@/engine/runtime/SceneProvider';
import { useSceneText } from '@/engine/artex/context';
import { useControls } from './styles';

type ButtonControl = {
  as: 'button';
  label: string;
  set?: Record<string, number | boolean>;
  step?: Record<string, number>;
  toggle?: string;
  animate?: Record<string, number>;
  duration?: number;
  ease?: string;
};

export default function Button({ control }: { control: ButtonControl }) {
  const sceneText = useSceneText();
  const { scope, set, setMany, animate } = useScene();
  const { focus, flat } = useControls();

  const onClick = () => {
    if (control.set) setMany(control.set);
    if (control.toggle) set(control.toggle, !scope[control.toggle]);
    if (control.step) {
      setMany(
        Object.fromEntries(
          Object.entries(control.step).map(([k, d]) => [k, Number(scope[k] ?? 0) + Number(d)])
        )
      );
    }
    if (control.animate) animate(control.animate, control.duration, control.ease);
  };

  return (
    <button
      type="button"
      onClick={onClick}
      className={
        flat
          ? 'look-button'
          : `min-h-[52px] flex-auto rounded-xl bg-primary-50 px-5 font-medium text-primary-600 transition-colors hover:bg-primary-100 ${focus}`
      }
    >
      {sceneText(control.label)}
    </button>
  );
}
