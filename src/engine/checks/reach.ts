export type ReachValue = number | boolean | [number, number];
export type ReachCondition = Record<string, ReachValue>;
export type ReachValues = Record<string, number | boolean>;
type Scene = {
  state: Record<string, { type: string; init: number | boolean | string; clock?: unknown }>;
  timeline?: readonly unknown[];
};
type Miss = { when: ReachCondition; why: string };
interface Reach {
  goal: ReachCondition;
  misses?: readonly Miss[];
}

const matches = (v: number | boolean | undefined, want: ReachValue): boolean => {
  if (typeof want === 'boolean') return v === want;
  if (typeof v !== 'number') return false;
  if (Array.isArray(want)) return want[0] <= v && v <= want[1];
  return Math.abs(v - want) <= 1e-6 * Math.max(1, Math.abs(want));
};

export const holds = (cond: ReachCondition, values: ReachValues): boolean =>
  Object.entries(cond).every(([name, want]) => matches(values[name], want));

export const isReached = (ex: Reach, values: ReachValues): boolean => holds(ex.goal, values);

export const reachMissHit =
  (_ex: Reach, values: ReachValues) =>
  (m: Miss): boolean =>
    holds(m.when, values);

export const reachStart = (scene: Scene): ReachValues => {
  const values: ReachValues = {};
  for (const [name, def] of Object.entries(scene.state))
    if (def.type !== 'enum' && def.clock === undefined) values[name] = def.init as number | boolean;
  return scene.timeline?.length ? { ...values, step: 1 } : values;
};

export const reachSolution = (ex: Reach): ReachValues =>
  Object.fromEntries(
    Object.entries(ex.goal).map(([name, want]) => [
      name,
      Array.isArray(want) ? (want[0] + want[1]) / 2 : want,
    ])
  );
