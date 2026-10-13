import type { ExprIR, Scope } from '@/engine/expr';
import { evalText } from '@/engine/expr';

export const LIVE_SPAN = /\$\{([^}]+)\}/g;
export const DRAG_MARK = /\[[^\]\n]+\]\{drag:([^}]*)\}/g;

export type LiveExprs = Record<string, ExprIR>;

export function fillLive(text: string, exprs: LiveExprs, scope: Scope): string {
  return text.replace(LIVE_SPAN, (whole, inner: string) => {
    const expr = exprs[inner.trim()];
    if (!expr) return whole;
    try {
      return evalText({ parts: [expr] }, scope);
    } catch {
      return '?';
    }
  });
}
