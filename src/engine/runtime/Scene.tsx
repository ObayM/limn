'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import { SceneProvider, useOptionalScene, useScene } from './SceneProvider';
import Timeline from './Timeline';
import SvgRenderer from '@/engine/renderers/svg/SvgRenderer';
import NumberlineRenderer from '@/engine/renderers/svg/NumberlineRenderer';
import Space3Renderer from '@/engine/renderers/svg/Space3Renderer';
import HeightView from '@/engine/renderers/svg/circuit/HeightView';
import HeightToggle, { type CircuitView } from '@/engine/controls/HeightToggle';
import { controlRegistry } from '@/engine/controls/registry';
import type { InputLayerConfig } from '@/engine/renderers/svg/InputLayer';
import type { SceneIR, PaneIR, Scope } from '@/engine/ir/types';

export type SceneCommand = {
  id: number;
  set: Record<string, number | boolean | string>;
  duration?: number;
};

function RunCommand({ command }: { command?: SceneCommand }) {
  const { animate, setMany } = useScene();
  const ran = useRef<number | null>(null);
  useEffect(() => {
    if (!command || ran.current === command.id) return;
    ran.current = command.id;
    const tween: Record<string, number> = {};
    const flip: Record<string, boolean | string> = {};
    for (const [k, v] of Object.entries(command.set)) {
      if (typeof v === 'number') tween[k] = v;
      else flip[k] = v;
    }
    if (Object.keys(flip).length) setMany(flip);
    if (Object.keys(tween).length) animate(tween, command.duration ?? 2000, 'easeInOut');
  }, [command, animate, setMany]);
  return null;
}

function Diagram(props: React.ComponentProps<typeof SvgRenderer>) {
  if (props.ir.space.type === 'numberline') return <NumberlineRenderer {...props} />;
  if (props.ir.space.type === 'space3') return <Space3Renderer {...props} />;
  return <SvgRenderer {...props} />;
}

type ViewProps = {
  ir: SceneIR;
  pane?: PaneIR;
  onTap?: (x: number, y: number) => void;
  marker?: { x: number; y: number; correct?: boolean };
  revealed?: boolean;
  inputLayer?: InputLayerConfig;
  tapLabel?: string;
  onStepChange?: (idx: number) => void;
  step?: number;
};

type RootProps = {
  ir: SceneIR;
  onScopeChange?: (scope: Scope) => void;
  command?: SceneCommand;
  initial?: Record<string, number>;
  children: React.ReactNode;
};

export function SceneRoot({ ir, onScopeChange, command, initial, children }: RootProps) {
  return (
    <SceneProvider ir={ir} onScopeChange={onScopeChange} initial={initial}>
      <RunCommand command={command} />
      {children}
    </SceneProvider>
  );
}

export function SceneView({
  ir,
  pane,
  onTap,
  marker,
  revealed,
  inputLayer,
  tapLabel,
  onStepChange,
  step,
}: ViewProps) {
  const second = useMemo(() => (pane ? { ...pane, state: ir.state } : null), [pane, ir.state]);
  const figure = useRef<HTMLElement>(null);
  const watch = useOptionalScene()?.watch;
  useEffect(() => {
    if (watch && figure.current) return watch(figure.current);
  }, [watch]);
  const heightable = ir.space.type === 'circuit' && ir.space.height === true;
  const [view, setView] = useState<CircuitView>('flat');
  const main =
    heightable && view === 'height' ? (
      <HeightView ir={ir} />
    ) : (
      <Diagram
        ir={ir}
        onTap={onTap}
        marker={marker}
        revealed={revealed}
        inputLayer={inputLayer}
        tapLabel={tapLabel}
      />
    );
  return (
    <figure ref={figure} className="overflow-hidden rounded-xl border border-neutral-200 bg-paper">
      <div className="[--color-card:var(--color-paper)]">
        {second ? (
          <div className="@container">
            <div className="grid grid-cols-1 items-start gap-4 @xl:grid-cols-2">
              <div className="min-w-0">{main}</div>
              <div className="min-w-0">
                <Diagram ir={second} revealed={revealed} />
              </div>
            </div>
          </div>
        ) : (
          main
        )}
      </div>
      {ir.timeline && ir.timeline.length > 0 && (
        <Timeline ir={ir} onStepChange={onStepChange} step={step} />
      )}
      {(heightable || (ir.controls && ir.controls.length > 0)) && (
        <div className="flex flex-wrap gap-2 border-t border-neutral-200 p-2.5">
          {heightable && <HeightToggle view={view} onChange={setView} />}
          {ir.controls?.map((control, i) => {
            const Control = controlRegistry[control.as];
            return Control ? <Control key={i} control={control} /> : null;
          })}
        </div>
      )}
    </figure>
  );
}

export function Scene({
  onScopeChange,
  command,
  initial,
  ...view
}: ViewProps & Omit<RootProps, 'ir' | 'children'>) {
  const { ir, pane } = view;
  const whole = useMemo(
    () => (pane ? { ...ir, objects: [...ir.objects, ...pane.objects] } : ir),
    [ir, pane]
  );
  return (
    <SceneRoot ir={whole} onScopeChange={onScopeChange} command={command} initial={initial}>
      <SceneView {...view} />
    </SceneRoot>
  );
}
