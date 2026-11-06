'use client';
import { useMemo, useState } from 'react';
import { useScene } from '@/engine/runtime/SceneProvider';
import { heightScene } from '@/engine/circuit/height';
import { useT } from '@/components/i18n/LocaleProvider';
import type { SceneIR } from '@/engine/ir/types';
import Space3Renderer from '../Space3Renderer';
import { useCircuit } from './useCircuit';

const START: [number, number] = [-62, 24];
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

export default function HeightView({ ir }: { ir: SceneIR }) {
  const { scope } = useScene();
  const circuit = useCircuit(ir.objects);
  const t = useT();
  const [camera, setCamera] = useState<[number, number]>(START);

  const lifted = useMemo(() => {
    if (!circuit || !ir.space.yDomain) return null;
    return heightScene(
      ir.objects,
      circuit,
      circuit.vmax,
      { x: ir.space.xDomain, y: ir.space.yDomain },
      scope
    );
  }, [circuit, ir, scope]);

  if (!lifted) return null;

  const turn = (dAz: number, dEl: number) =>
    setCamera(([az, el]) => [az + dAz, clamp(el + dEl, 8, 80)]);

  const onPointerDown = (e: React.PointerEvent) => {
    let last = [e.clientX, e.clientY];
    const move = (ev: PointerEvent) => {
      turn((ev.clientX - last[0]) * 0.6, (ev.clientY - last[1]) * 0.4);
      last = [ev.clientX, ev.clientY];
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

  const onKeyDown = (e: React.KeyboardEvent) => {
    const step = { ArrowLeft: [-6, 0], ArrowRight: [6, 0], ArrowUp: [0, 5], ArrowDown: [0, -5] }[
      e.key
    ];
    if (!step) return;
    e.preventDefault();
    turn(step[0], step[1]);
  };

  const view: SceneIR = {
    ...ir,
    space: {
      type: 'space3',
      xDomain: lifted.xDomain,
      yDomain: lifted.yDomain,
      zDomain: lifted.zDomain,
      camera,
      axes: false,
      ...(ir.space.alt && { alt: ir.space.alt }),
    },
    objects: lifted.objects as unknown as SceneIR['objects'],
    state: {},
    controls: [],
    timeline: undefined,
  };

  return (
    <div
      tabIndex={0}
      aria-label={t('scene.heightTurn')}
      onPointerDown={onPointerDown}
      onKeyDown={onKeyDown}
      className="cursor-grab touch-none active:cursor-grabbing"
    >
      <Space3Renderer ir={view} />
    </div>
  );
}
