type Value = number | boolean | string;
type Option = { text: string; set?: Record<string, Value> };
type Moves = { steps: { options: Option[]; correct: number }[] };

export function movesSceneSet(
  ex: Moves,
  picks: unknown,
  initial: Record<string, Value>
): Record<string, Value> | null {
  const keys = new Set(
    ex.steps.flatMap((st) => st.options.flatMap((o) => Object.keys(o.set ?? {})))
  );
  if (!keys.size) return null;
  const out: Record<string, Value> = {};
  for (const k of keys) out[k] = initial[k];
  for (const [i, st] of ex.steps.entries()) {
    const last = Array.isArray(picks) && Array.isArray(picks[i]) ? picks[i].at(-1) : undefined;
    if (last === undefined) break;
    Object.assign(out, st.options[last]?.set);
    if (last !== st.correct) break;
  }
  return out;
}
