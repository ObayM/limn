'use client';

import { createContext, useContext } from 'react';

const LinkContext = createContext('a');

export function LinkProvider({ link, children }) {
  return <LinkContext.Provider value={link}>{children}</LinkContext.Provider>;
}

export function useLink() {
  return useContext(LinkContext);
}
