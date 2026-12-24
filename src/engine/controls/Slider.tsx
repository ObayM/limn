'use client';
import { useScene } from '@/engine/runtime/SceneProvider';
import { shortNum } from '@/engine/format';
import { useSceneText } from '@/engine/artex/context';
import { useT } from '@/components/i18n/LocaleProvider';
import { useControls } from './styles';

type SliderControl = {
  as: 'slider';
  bind: string;
  label?: string;
  min?: number;
  max?: number;
  step?: number;
};

const TRACK = 'absolute left-0 top-1/2 -mt-[3px] h-1.5 rounded-full';

export default function Slider({ control }: { control: SliderControl }) {
  const { scope, set, ir } = useScene();
  const { row, name: title, readout, flat } = useControls();
  const t = useT();
  const def = ir.state[control.bind];
  const dnum = def?.type === 'number' ? def : undefined;

  const min = control.min ?? dnum?.min ?? 0;
  const max = control.max ?? dnum?.max ?? 100;
  const step = control.step ?? dnum?.step ?? ((max - min) / 100 || 1);
  const val = Number(scope[control.bind] ?? min);
  const pct = max > min ? ((val - min) / (max - min)) * 100 : 0;

  const name = control.label || control.bind;
  const sceneText = useSceneText();
  const shown = shortNum(val);

  return (
    <label className={row}>
      <span className={title}>{sceneText(name)}</span>
      <span className={flat ? 'look-range' : 'relative h-8 min-w-20 flex-1'}>
        <input
          type="range"
          min={min}
          max={max}
          step={step}
          value={val}
          aria-label={name}
          aria-valuetext={t('scene.valueIs', { name, value: shown })}
          onChange={(e) => set(control.bind, Number(e.target.value))}
          className={
            flat ? undefined : 'peer absolute inset-0 z-10 h-full w-full cursor-pointer opacity-0'
          }
        />
        <span className={flat ? 'look-track' : `${TRACK} w-full bg-neutral-200`} />
        <span
          className={flat ? 'look-fill' : `${TRACK} bg-primary-500`}
          style={{ width: `${pct}%` }}
        />
        <span
          className={
            flat
              ? 'look-thumb'
              : 'pointer-events-none absolute top-1/2 -ml-[11px] -mt-[11px] h-[22px] w-[22px] rounded-full border-2 border-primary-500 bg-white peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-primary-500'
          }
          style={{ left: `${pct}%` }}
        />
      </span>
      <output className={readout}>{sceneText(shown)}</output>
    </label>
  );
}
