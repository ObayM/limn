import type { SceneIR } from '@/engine/ir/types';

type Settings = Record<string, number | boolean>;

function baseState(ir: SceneIR): Settings {
  const s: Settings = {};
  for (const [k, def] of Object.entries(ir.state)) {
    if (def.type === 'boolean' || (def.type === 'number' && !def.keep && def.clock === undefined))
      s[k] = def.init;
  }
  return s;
}

export function foldTo(ir: SceneIR, i: number): Settings {
  const s = baseState(ir);
  const steps = ir.timeline ?? [];
  for (let j = 0; j <= i && j < steps.length; j++) {
    const st = steps[j];
    if (st.set) Object.assign(s, st.set);
    if (st.animate) Object.assign(s, st.animate);
  }
  return s;
}
