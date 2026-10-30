'use client';
import React, {
  createContext,
  useContext,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import type { SceneIR, Scope } from '@/engine/ir/types';
import { evalNumber } from './eval';
import { onFrame, prefersReducedMotion } from './frames';
import { clockNames, onlyClocksMoved, stepClocks } from './clock';
import {
  circuitReference,
  solveScene,
  type CircuitReference,
  type CircuitSolution,
} from '@/engine/circuit/scene';

export type CircuitView = CircuitSolution & CircuitReference;

type SceneCtx = {
  scope: Scope;
  set: (key: string, value: number | boolean | string) => void;
  setMany: (values: Record<string, number | boolean | string>) => void;
  animate: (targets: Record<string, number>, duration?: number, ease?: string) => void;
  ir: SceneIR;
  attention: Attention;
  setAttention: (a: Attention) => void;
  traces: Record<string, [number, number][]>;
  circuit: CircuitView | null;
  watch?: (el: Element) => () => void;
};

const MAX_TRACE = 600;

export type Attention = { indicate?: string[]; focus?: string[]; surround?: string[] };

const NO_ATTENTION: Attention = {};

const Ctx = createContext<SceneCtx | null>(null);

// easing curves for tweens. t goes 0 -> 1
const EASES: Record<string, (t: number) => number> = {
  linear: (t) => t,
  easeIn: (t) => t * t,
  easeOut: (t) => 1 - (1 - t) * (1 - t),
  easeInOut: (t) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2),
};

type Tween = {
  from: number;
  to: number;
  start: number;
  duration: number;
  ease: (t: number) => number;
};

function initScope(ir: SceneIR, initial?: Record<string, number>): Scope {
  const scope: Scope = {};
  for (const [key, def] of Object.entries(ir.state)) {
    scope[key] = def.init;
  }
  for (const [key, v] of Object.entries(initial ?? {})) {
    if (ir.state[key]?.type === 'number') scope[key] = clampVal(ir, key, v);
  }
  return scope;
}

// keep numbers inside their declared min/max
function clampVal(
  ir: SceneIR,
  key: string,
  value: number | boolean | string
): number | boolean | string {
  const def = ir.state[key];
  if (def?.type === 'number' && typeof value === 'number') {
    let v = value;
    if (def.min != null) v = Math.max(def.min, v);
    if (def.max != null) v = Math.min(def.max, v);
    return Number.isFinite(v) ? Number(v.toPrecision(12)) : v;
  }
  return value;
}

export function SceneProvider({
  ir,
  children,
  onScopeChange,
  initial,
  values,
}: {
  ir: SceneIR;
  children: React.ReactNode;
  onScopeChange?: (scope: Scope) => void;
  initial?: Record<string, number>;
  values?: Scope;
}) {
  const [scope, setScope] = useState<Scope>(() => initScope(ir, initial));
  const [attention, setAttention] = useState<Attention>(NO_ATTENTION);
  const [traces, setTraces] = useState<Record<string, [number, number][]>>({});
  const scopeRef = useRef(scope);
  const tweensRef = useRef<Map<string, Tween>>(new Map());
  const rafRef = useRef<number | null>(null);
  const onScopeChangeRef = useRef(onScopeChange);
  useEffect(() => {
    onScopeChangeRef.current = onScopeChange;
  }, [onScopeChange]);

  // a live preview swaps a freshly compiled ir into a mounted provider, so the
  // scope has to follow the declarations. keyed on the decls rather than the ir
  // so dragging a slider survives an edit that leaves the params alone.
  const stateSig = JSON.stringify(Object.entries(ir.state).map(([k, d]) => [k, d.init]));
  const [seenSig, setSeenSig] = useState(stateSig);
  if (seenSig !== stateSig) {
    setSeenSig(stateSig);
    setScope(initScope(ir));
  }

  const reference = useMemo(
    () => (ir.space.type === 'circuit' ? circuitReference(ir) : null),
    [ir]
  );
  const base = useMemo(() => (values ? { ...scope, ...values } : scope), [scope, values]);
  const circuit = useMemo(
    () => (reference ? { ...solveScene(ir.objects, base), ...reference } : null),
    [ir, base, reference]
  );
  const view = useMemo(() => (circuit ? { ...base, ...circuit.scope } : base), [base, circuit]);
  const viewRef = useRef(view);
  const sentRef = useRef<Scope | null>(null);
  const clocks = useMemo(() => clockNames(ir.state), [ir]);
  const clocksRef = useRef(clocks);
  const clocked = clocks.length > 0;
  const [onScreen, setOnScreen] = useState(0);

  useEffect(() => {
    scopeRef.current = scope;
  }, [scope]);
  useEffect(() => {
    clocksRef.current = clocks;
  }, [clocks]);
  useEffect(() => {
    viewRef.current = view;
    const sent = sentRef.current;
    sentRef.current = base;
    if (sent && onlyClocksMoved(sent, base, clocksRef.current)) return;
    onScopeChangeRef.current?.(view);
  }, [view, base]);

  // scopeRef leads and the state mirrors it, so a set() followed synchronously
  // by an animate() reads the value the user just produced, not last render's
  const commit = useCallback(
    (next: Scope) => {
      scopeRef.current = next;
      setScope(next);
      const traced = ir.objects.filter(
        (o) => o.type === 'point' && (o as { trace?: boolean }).trace
      ) as unknown as { id: string; x: never; y: never }[];
      if (!traced.length) return;
      const at =
        ir.space.type === 'circuit' ? { ...next, ...solveScene(ir.objects, next).scope } : next;
      setTraces((prev) => {
        const out = { ...prev };
        for (const o of traced) {
          const x = evalNumber(o.x, at);
          const y = evalNumber(o.y, at);
          if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
          const path = out[o.id] ?? [];
          const last = path[path.length - 1];
          if (last && last[0] === x && last[1] === y) continue;
          out[o.id] = [...path, [x, y] as [number, number]].slice(-MAX_TRACE);
        }
        return out;
      });
    },
    [ir]
  );

  const stopTweens = useCallback((keys: Iterable<string>) => {
    for (const k of keys) tweensRef.current.delete(k);
    if (tweensRef.current.size === 0 && rafRef.current != null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
  }, []);

  useEffect(
    () => () => {
      if (rafRef.current != null) cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
      tweensRef.current.clear();
    },
    []
  );

  // a manual set (drag/slider) drops that key's tween so the user wins
  const set = useCallback(
    (key: string, value: number | boolean | string) => {
      stopTweens([key]);
      commit({ ...scopeRef.current, [key]: clampVal(ir, key, value) });
    },
    [ir, commit, stopTweens]
  );

  const setMany = useCallback(
    (values: Record<string, number | boolean | string>) => {
      stopTweens(Object.keys(values));
      const next = { ...scopeRef.current };
      for (const k in values) next[k] = clampVal(ir, k, values[k]);
      commit(next);
    },
    [ir, commit, stopTweens]
  );

  // tween numeric keys from where they are now to the targets. tweens are
  // tracked per key, so retargeting one key leaves the others running instead
  // of stranding them wherever the interrupted frame left them.
  const animate = useCallback(
    (targets: Record<string, number>, duration = 600, ease = 'easeInOut') => {
      if (prefersReducedMotion()) {
        setMany(targets);
        return;
      }
      const easeFn = EASES[ease] ?? EASES.easeInOut;
      const start = performance.now();
      const cur = scopeRef.current;
      for (const k in targets) {
        tweensRef.current.set(k, {
          from: typeof cur[k] === 'number' ? (cur[k] as number) : 0,
          to: targets[k],
          start,
          duration,
          ease: easeFn,
        });
      }
      if (rafRef.current != null) return;

      const tick = (now: number) => {
        const tweens = tweensRef.current;
        const next = { ...scopeRef.current };
        for (const [k, tw] of tweens) {
          const p = tw.duration <= 0 ? 1 : Math.min(1, (now - tw.start) / tw.duration);
          next[k] = clampVal(ir, k, tw.from + (tw.to - tw.from) * tw.ease(p));
          if (p >= 1) tweens.delete(k);
        }
        commit(next);
        rafRef.current = tweens.size ? requestAnimationFrame(tick) : null;
      };
      rafRef.current = requestAnimationFrame(tick);
    },
    [ir, commit, setMany]
  );

  const watch = useCallback((el: Element) => {
    if (typeof IntersectionObserver === 'undefined') {
      setOnScreen((n) => n + 1);
      return () => setOnScreen((n) => n - 1);
    }
    let seen = false;
    const io = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting === seen) return;
      seen = entry.isIntersecting;
      setOnScreen((n) => n + (seen ? 1 : -1));
    });
    io.observe(el);
    return () => {
      io.disconnect();
      if (seen) setOnScreen((n) => n - 1);
    };
  }, []);

  const ticking = clocked && onScreen > 0;
  useEffect(() => {
    if (!ticking || prefersReducedMotion()) return;
    return onFrame((dt) => {
      const now = scopeRef.current;
      const moved = stepClocks(ir.state, { ...viewRef.current, ...now }, dt);
      if (Object.keys(moved).length) commit({ ...now, ...moved });
    });
  }, [ticking, ir, commit]);

  return (
    <Ctx.Provider
      value={{
        scope: view,
        set,
        setMany,
        animate,
        ir,
        attention,
        setAttention,
        traces,
        circuit,
        ...(clocked && { watch }),
      }}
    >
      {children}
    </Ctx.Provider>
  );
}

export const useOptionalScene = (): SceneCtx | null => useContext(Ctx);

export function useScene(): SceneCtx {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error('useScene must be used inside <SceneProvider>');
  return ctx;
}
