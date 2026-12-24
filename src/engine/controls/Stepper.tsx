'use client';
import { useScene } from '@/engine/runtime/SceneProvider';
import { shortNum } from '@/engine/format';
import { useSceneText } from '@/engine/artex/context';
import { useT } from '@/components/i18n/LocaleProvider';
import { useControls } from './styles';

type StepperControl = { as: 'stepper'; bind: string; label?: string; step?: number };

export default function Stepper({ control }: { control: StepperControl }) {
  const { scope, set, ir } = useScene();
  const t = useT();
  const def = ir.state[control.bind];
  const dnum = def?.type === 'number' ? def : undefined;
  const step = control.step ?? dnum?.step ?? 1;
  const val = Number(scope[control.bind] ?? 0);

  const { row, name: title, readout, focus, flat } = useControls();
  const btn = flat
    ? 'look-button'
    : `tap-target grid h-9 w-9 place-items-center rounded-[10px] border border-neutral-300 bg-card font-mono text-lg text-neutral-900 transition-colors hover:border-primary-300 ${focus}`;

  const name = control.label || control.bind;
  const sceneText = useSceneText();
  const shown = shortNum(val);

  return (
    <div className={row}>
      <span className={title}>{sceneText(name)}</span>
      <div className={flat ? 'look-player' : 'ms-auto flex items-center gap-2'}>
        <button
          type="button"
          aria-label={t('scene.decrease', { name })}
          onClick={() => set(control.bind, val - step)}
          className={btn}
        >
          −
        </button>
        <span
          role="status"
          aria-label={t('scene.valueIs', { name, value: shown })}
          className={flat ? readout : `${readout} min-w-[3ch] text-center`}
        >
          {sceneText(shown)}
        </span>
        <button
          type="button"
          aria-label={t('scene.increase', { name })}
          onClick={() => set(control.bind, val + step)}
          className={btn}
        >
          +
        </button>
      </div>
    </div>
  );
}
