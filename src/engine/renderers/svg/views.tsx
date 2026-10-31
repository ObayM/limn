import type { ComponentType } from 'react';
import type { SceneIR } from '@/engine/ir/types';
import HeightView from './circuit/HeightView';
import HeightToggle from '@/engine/controls/HeightToggle';

// a second way to draw a scene, switched with a toggle under it
export interface AltView {
  available(ir: SceneIR): boolean;
  View: ComponentType<{ ir: SceneIR }>;
  Toggle: ComponentType<{ on: boolean; onChange: (on: boolean) => void }>;
}

const heightView: AltView = {
  available: (ir) => ir.space.type === 'circuit' && ir.space.height === true,
  View: HeightView,
  Toggle: ({ on, onChange }) => (
    <HeightToggle view={on ? 'height' : 'flat'} onChange={(v) => onChange(v === 'height')} />
  ),
};

export const ALT_VIEWS: readonly AltView[] = [heightView];
