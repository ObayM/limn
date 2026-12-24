import type { SceneIR, SceneObject, Scope } from '@/engine/ir/types';
import { evalNumber, evalBool } from '@/engine/runtime/eval';
import { solveCircuit, type CircuitElement } from './solve';
import { circuitGroups, endsOf, isAutoId, isPart, nodeKey, type PartIR } from './parts';

export interface CircuitSolution {
  V: Record<string, number>;
  I: Record<string, number>;
  short: boolean;
  scope: Scope;
  degree: Record<string, number>;
}

export type SceneSolution = CircuitSolution & { circuits?: Record<number, CircuitSolution> };

const clean = (v: number) => (Number.isFinite(v) ? Number(v.toPrecision(12)) : v);
const rinOf = (p: PartIR, scope: Scope) => {
  const r = p.rin === undefined ? 0 : evalNumber(p.rin, scope);
  return r > 0 && Number.isFinite(r) ? r : 0;
};

const visible = (p: PartIR, scope: Scope) => !p.visibleIf || evalBool(p.visibleIf, scope);

export function isClosed(p: PartIR, scope: Scope): boolean {
  if (p.bind) return scope[p.bind] === true;
  return p.closed === undefined || evalBool(p.closed, scope);
}

export function isThrown(p: PartIR, scope: Scope): boolean {
  if (p.bind) return scope[p.bind] === true;
  return p.thrown !== undefined && evalBool(p.thrown, scope);
}

export function isOpen(p: PartIR, scope: Scope): boolean {
  return p.open !== undefined && evalBool(p.open, scope);
}

function element(p: PartIR, scope: Scope): CircuitElement | null {
  const [a, b] = [nodeKey(p.from), nodeKey(p.to)];
  switch (p.kind) {
    case 'wire':
    case 'ammeter':
      return { id: p.id, kind: 'wire', a, b };
    case 'voltmeter':
      return { id: p.id, kind: 'open', a, b };
    case 'switch':
      return { id: p.id, kind: isClosed(p, scope) ? 'wire' : 'open', a, b };
    case 'switch2': {
      if (isOpen(p, scope)) return null;
      const throwTo = isThrown(p, scope) ? p.to2 : p.to;
      return throwTo ? { id: p.id, kind: 'wire', a, b: nodeKey(throwTo) } : null;
    }
    case 'resistor':
    case 'lamp':
    case 'rheostat':
      return { id: p.id, kind: 'resistor', a, b, ohm: evalNumber(p.ohm ?? 0, scope) };
    case 'battery':
      return {
        id: p.id,
        kind: 'battery',
        a: b,
        b: a,
        emf: evalNumber(p.emf ?? 0, scope),
        rin: rinOf(p, scope),
      };
    default:
      return null;
  }
}

const probed = (elements: CircuitElement[], id: string) =>
  elements.map((e) => (e.id === id && e.kind === 'battery' ? { ...e, emf: 1 } : e));

function solveOne(parts: PartIR[], scope: Scope): CircuitSolution {
  const several = parts.some((p) => p.circuit !== undefined);
  const live = parts.filter((p) => visible(p, scope));
  const elements = live.map((p) => element(p, scope)).filter((e) => e !== null);
  const solved = solveCircuit(elements);

  const I: Record<string, number> = {};
  for (const p of parts) {
    const i = solved.I[p.id] ?? 0;
    I[p.id] = p.kind === 'battery' ? -i : i;
  }

  const potential = (pt: [number, number]) => solved.V[nodeKey(pt)] ?? NaN;
  const out: Scope = several ? {} : { short: solved.short };
  const batteries = live.filter((p) => p.kind === 'battery');
  for (const p of parts) {
    if (isAutoId(p.id)) continue;
    if (p.kind === 'node') {
      out[`V_${p.id}`] = clean(potential(p.from));
      continue;
    }
    if (p.kind === 'switch2') {
      out[`I_${p.id}`] = clean(solved.short ? NaN : Math.abs(I[p.id]));
      continue;
    }
    const drop = Math.abs(potential(p.from) - potential(p.to));
    const v = solved.short ? NaN : Number.isFinite(drop) ? drop : 0;
    const i = solved.short ? NaN : Math.abs(I[p.id]);
    out[`I_${p.id}`] = clean(i);
    out[`V_${p.id}`] = clean(v);
    out[`P_${p.id}`] = clean(v * i);
  }
  if (parts.filter((p) => p.kind === 'battery').length === 1) {
    const named = parts.find((p) => p.kind === 'battery');
    const bat = batteries[0];
    const emf = bat ? evalNumber(bat.emf ?? 0, scope) : 0;
    const probe = bat && emf === 0 && !solved.short ? solveCircuit(probed(elements, bat.id)) : null;
    const i = bat ? Math.abs(probe ? (probe.I[bat.id] ?? 0) : I[bat.id]) : 0;
    const req =
      bat && !solved.short && i > 1e-12
        ? clean((probe ? 1 : emf) / i - rinOf(bat, scope))
        : Infinity;
    if (!several) out.Req = req;
    if (named && !isAutoId(named.id)) {
      out[`Req_${named.id}`] = req;
      out[`short_${named.id}`] = solved.short;
    }
  }

  const degree: Record<string, number> = {};
  for (const p of live) {
    if (p.kind === 'node') continue;
    for (const pt of endsOf(p)) degree[nodeKey(pt)] = (degree[nodeKey(pt)] ?? 0) + 1;
  }

  return { V: solved.V, I, short: solved.short, scope: out, degree };
}

export function solveScene(objects: SceneObject[], scope: Scope): SceneSolution {
  const groups = circuitGroups(objects.filter(isPart));
  if (groups.length <= 1) return solveOne(groups[0] ?? [], scope);
  const each = groups.map((group) => solveOne(group, scope));
  return {
    ...each[0],
    I: Object.assign({}, ...each.map((e) => e.I)),
    scope: Object.assign({}, ...each.map((e) => e.scope)),
    circuits: Object.fromEntries(groups.map((g, i) => [g[0].circuit ?? 0, each[i]])),
  };
}

export function partPower(solved: CircuitSolution, p: PartIR): number {
  if (solved.short) return NaN;
  const drop = Math.abs((solved.V[nodeKey(p.from)] ?? NaN) - (solved.V[nodeKey(p.to)] ?? NaN));
  return Number.isFinite(drop) ? drop * Math.abs(solved.I[p.id] ?? 0) : 0;
}

export interface CircuitReference {
  vmax: number;
  iref: number;
  full: Record<string, number>;
  chain: Record<string, { at: number; sense: 1 | -1; loop?: number }>;
}

function chains(parts: PartIR[]): CircuitReference['chain'] {
  const segs = parts.filter((p) => p.kind !== 'node' && p.kind !== 'switch2');
  const meets = new Map<string, PartIR[]>();
  for (const p of segs)
    for (const pt of [p.from, p.to]) meets.set(nodeKey(pt), [...(meets.get(nodeKey(pt)) ?? []), p]);
  const length = (p: PartIR) => Math.hypot(p.to[0] - p.from[0], p.to[1] - p.from[1]);
  const out: CircuitReference['chain'] = {};
  const walk = (first: PartIR, entry: string) => {
    let part: PartIR | undefined = first;
    let node = entry;
    let at = 0;
    const seen: string[] = [];
    while (part && !(part.id in out)) {
      seen.push(part.id);
      const forward = nodeKey(part.from) === node;
      out[part.id] = forward ? { at, sense: 1 } : { at: at + length(part), sense: -1 };
      at += length(part);
      node = nodeKey(forward ? part.to : part.from);
      const here: PartIR[] = meets.get(node) ?? [];
      const prev: PartIR = part;
      part = here.length === 2 ? here.find((q) => q !== prev) : undefined;
    }
    return { seen, at };
  };
  for (const [key, here] of meets) if (here.length !== 2) for (const p of here) walk(p, key);
  for (const p of segs) {
    const { seen, at } = walk(p, nodeKey(p.from));
    for (const id of seen) out[id].loop = at;
  }
  return out;
}

export function circuitReference(ir: SceneIR): CircuitReference {
  const init: Scope = {};
  for (const [k, d] of Object.entries(ir.state)) init[k] = d.init;
  const parts = ir.objects.filter(isPart);
  const stretched = { ...init };
  for (const [k, d] of Object.entries(ir.state))
    if (d.type === 'number' && d.max != null) stretched[k] = d.max;
  const totalEmf = (scope: Scope) =>
    parts
      .filter((p) => p.kind === 'battery' && visible(p, scope))
      .reduce((s, p) => s + Math.abs(evalNumber(p.emf ?? 0, scope)), 0);
  const vmax = Math.max(totalEmf(init), totalEmf(stretched)) || 1;

  const lampPower = (scope: Scope) => {
    const solved = solveScene(ir.objects, scope);
    const powers = parts
      .filter((p) => p.kind === 'lamp')
      .map((p) => partPower(solved, p))
      .filter(Number.isFinite);
    return Math.max(0, ...powers);
  };
  const closeAll = (scope: Scope) => {
    const out = { ...scope };
    for (const p of parts)
      if ((p.kind === 'switch' || p.kind === 'switch2') && p.bind) out[p.bind] = true;
    return out;
  };
  const tries = [init, closeAll(init), stretched, closeAll(stretched)];
  const brightest = tries.map(lampPower).find((w) => w > 0) ?? 1;
  const biggestCurrent = (scope: Scope) =>
    Math.max(
      0,
      ...Object.values(solveScene(ir.objects, scope).I).map(Math.abs).filter(Number.isFinite)
    );
  const iref = tries.map(biggestCurrent).find((i) => i > 1e-12) ?? 1;

  const full: Record<string, number> = {};
  for (const p of parts) if (p.kind === 'lamp') full[p.id] = p.full ?? brightest;
  return { vmax, iref, full, chain: chains(parts) };
}

const lamps = new WeakMap<SceneIR, number>();

export function brightestLamp(ir: SceneIR): number {
  const known = lamps.get(ir);
  if (known !== undefined) return known;
  const states = Object.entries(ir.state);
  const pushed = (to: 'init' | 'max' | 'min'): Scope =>
    Object.fromEntries(
      states.map(([k, d]) => [k, (d.type === 'number' ? d[to] : undefined) ?? d.init])
    );
  const bases = [pushed('init'), pushed('max'), pushed('min')];
  const flips = states
    .filter(([, d]) => d.type === 'boolean')
    .flatMap(([k]) => bases.map((base) => ({ ...base, [k]: !base[k] })));
  const parts = ir.objects.filter(isPart);
  const binds = parts.filter((p) => p.bind).map((p) => [p.bind!, true]);
  const powers = [...bases, ...flips]
    .flatMap((scope) => [scope, { ...scope, ...Object.fromEntries(binds) }])
    .flatMap((scope) => {
      const solved = solveScene(ir.objects, scope);
      return parts.filter((p) => p.kind === 'lamp').map((p) => partPower(solved, p));
    })
    .filter(Number.isFinite);
  const brightest = Math.max(0, ...powers) || 1;
  lamps.set(ir, brightest);
  return brightest;
}
