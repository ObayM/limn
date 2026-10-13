'use client';
import React, { createContext, useContext, useMemo } from 'react';
import { fillLive, type LiveExprs } from '@/engine/live';
import { useOptionalScene } from './SceneProvider';

const NONE: LiveExprs = {};
const Ctx = createContext<LiveExprs>(NONE);

export function LiveText({ exprs, children }: { exprs?: LiveExprs; children: React.ReactNode }) {
  return <Ctx.Provider value={exprs ?? NONE}>{children}</Ctx.Provider>;
}

export type LiveParam = {
  value: number;
  min: number;
  max: number;
  step: number;
  set: (value: number) => void;
};

export type Live = {
  fill: (text: string) => string;
  param: (name: string) => LiveParam | null;
};

export function useLive(): Live | null {
  const exprs = useContext(Ctx);
  const scene = useOptionalScene();
  return useMemo(() => {
    if (!scene) return null;
    const { scope, set, ir } = scene;
    return {
      fill: (text) => fillLive(text, exprs, scope),
      param: (name) => {
        const def = ir.state[name];
        const value = scope[name];
        if (def?.type !== 'number' || typeof value !== 'number') return null;
        if (def.min == null || def.max == null || def.max <= def.min) return null;
        const step = def.step && def.step > 0 ? def.step : (def.max - def.min) / 100;
        return { value, min: def.min, max: def.max, step, set: (v) => set(name, v) };
      },
    };
  }, [exprs, scene]);
}
