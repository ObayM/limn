'use client';
import { createContext, useContext, useMemo } from 'react';

const TermsContext = createContext(null);

export function TermsProvider({ terms, children }) {
  const byKey = useMemo(
    () => (terms?.length ? new Map(terms.map((t) => [t.key, t])) : null),
    [terms]
  );
  return <TermsContext.Provider value={byKey}>{children}</TermsContext.Provider>;
}

export const useTerm = (key) => useContext(TermsContext)?.get(key) ?? null;
