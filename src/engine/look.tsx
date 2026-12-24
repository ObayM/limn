'use client';
import { createContext, useContext, useMemo, type ReactNode } from 'react';

export type Theme = 'dark' | 'light';
export type Look = { theme: Theme; names?: string };

const LookContext = createContext<Look | null>(null);

export function LookProvider({ theme, names, children }: Look & { children: ReactNode }) {
  const look = useMemo(() => ({ theme, names }), [theme, names]);
  return <LookContext.Provider value={look}>{children}</LookContext.Provider>;
}

export function useLook(): Look | null {
  return useContext(LookContext);
}
