'use client';
import { createContext, createElement, useContext, type HTMLAttributes, type Ref } from 'react';
import clsx from 'clsx';

const Inside = createContext(false);

type Props = HTMLAttributes<HTMLElement> & {
  as?: 'div' | 'figure';
  ref?: Ref<HTMLElement | null>;
  [data: `data-${string}`]: unknown;
};

// Limn's stylesheet only styles elements inside .limn-root, so whatever Limn renders outermost carries it.
export function LimnRoot({ as = 'div', className, ...props }: Props) {
  const inside = useContext(Inside);
  return (
    <Inside.Provider value>
      {createElement(as, { ...props, className: clsx(!inside && 'limn-root', className) })}
    </Inside.Provider>
  );
}
