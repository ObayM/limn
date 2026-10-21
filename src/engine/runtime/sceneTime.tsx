'use client';
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import type { ExprIR } from '@/engine/expr';
import type { Scope } from '@/engine/ir/types';
import { evalBool } from './eval';
import { onFrame, prefersReducedMotion } from './frames';

export type Cond = string | ExprIR;

export interface SceneTime {
  now: number;
  since(cond: Cond, scope: Scope): number | undefined;
}

const Ctx = createContext<SceneTime | null>(null);

export function SceneTimeProvider({ time, children }: { time: SceneTime; children: ReactNode }) {
  return <Ctx.Provider value={time}>{children}</Ctx.Provider>;
}

function useLiveTime(on: boolean): SceneTime {
  const [now, setNow] = useState(0);
  const flips = useRef(new Map<string, number>());
  useEffect(() => {
    if (!on || prefersReducedMotion()) return;
    return onFrame((dt) => setNow((t) => t + dt));
  }, [on]);
  return {
    now,
    since(cond, scope) {
      const key = JSON.stringify(cond);
      if (!evalBool(cond, scope)) {
        flips.current.delete(key);
        return undefined;
      }
      if (!flips.current.has(key)) flips.current.set(key, now);
      return flips.current.get(key);
    },
  };
}

export function useSceneTime(): SceneTime {
  const given = useContext(Ctx);
  const live = useLiveTime(given === null);
  return given ?? live;
}
