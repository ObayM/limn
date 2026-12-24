import type { PointerEvent as Press } from 'react';
import { useScene } from '@/engine/runtime/SceneProvider';
import type { SceneIR } from '@/engine/ir/types';

const PER_PIXEL = 0.5;

export function useTurn(ir: SceneIR): ((e: Press) => void) | undefined {
  const { scope, set } = useScene();
  const [az, el] = (ir.space.camera ?? []).map((angle) =>
    typeof angle === 'object' && angle.k === 'id' && angle.name in ir.state ? angle.name : null
  );
  if (!az && !el) return undefined;
  return (e) => {
    if ((e.target as Element).closest('.look-handle')) return;
    const from = [e.clientX, e.clientY];
    const start = [az, el].map((name) => (name ? Number(scope[name]) : 0));
    const move = (ev: PointerEvent) => {
      const [dx, dy] = [ev.clientX - from[0], ev.clientY - from[1]];
      if (az) set(az, start[0] - dx * PER_PIXEL);
      if (el) set(el, Math.min(90, Math.max(-90, start[1] + dy * PER_PIXEL)));
    };
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
  };
}
