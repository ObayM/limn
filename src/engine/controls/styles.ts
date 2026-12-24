import { useLook } from '@/engine/look';

const FOCUS =
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-500';

export const CTL =
  'flex min-h-[52px] flex-[1_1_15rem] items-center gap-3 rounded-xl border border-neutral-200 bg-card px-4 py-1.5';
export const CTL_NAME = 'whitespace-nowrap font-serif text-xl text-neutral-800';
export const READOUT =
  'min-w-[2.5ch] text-end font-mono text-base font-semibold tabular-nums text-neutral-900';
export const CTL_FOCUS = FOCUS;

const PLAIN = { row: CTL, name: CTL_NAME, readout: READOUT, focus: CTL_FOCUS };
const FLAT: typeof PLAIN = {
  row: 'look-control',
  name: 'look-name',
  readout: 'look-readout',
  focus: '',
};

export function useControls() {
  const flat = useLook() !== null;
  return { ...(flat ? FLAT : PLAIN), flat };
}
