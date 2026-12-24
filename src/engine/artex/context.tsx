'use client';
import { createContext, useContext, type ReactNode } from 'react';
import { useLook } from '@/engine/look';
import { arabicSceneText, latinSceneText } from './sceneText';
import { bookSceneText, figureTex } from './bookText';

export type MathNotation = 'latin' | 'ar';

const NotationContext = createContext<MathNotation>('latin');

export function MathNotationProvider({
  notation,
  children,
}: {
  notation: MathNotation;
  children: ReactNode;
}) {
  return <NotationContext.Provider value={notation}>{children}</NotationContext.Provider>;
}

export function useMathNotation(): MathNotation {
  return useContext(NotationContext);
}

export function useSceneText(): (s: string) => string {
  const look = useLook();
  if (useContext(NotationContext) !== 'ar') return latinSceneText;
  return look ? bookSceneText : arabicSceneText;
}

const wordsOnly = () => null;

export function useFigureTex(): (s: string) => string | null {
  const look = useLook();
  return useContext(NotationContext) === 'ar' && look ? figureTex : wordsOnly;
}
