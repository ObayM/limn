import { evalExpr } from '@/engine/expr';
import type { ExprIR, Scope } from '@/engine/expr';

export function withDefs(defs: Record<string, ExprIR> | undefined, scope: Scope): Scope {
  if (!defs) return scope;
  const out = { ...scope };
  for (const [name, e] of Object.entries(defs)) {
    try {
      out[name] = evalExpr(e, scope);
    } catch {
      out[name] = NaN;
    }
  }
  return out;
}
