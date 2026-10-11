import type { SceneIR, SceneObject, Scope } from '@/engine/ir/types';
import { evalNumber, evalBool } from '@/engine/runtime/eval';
import { solveCircuit, type CircuitElement } from './solve';
import { isAutoId, isPart, nodeKey, type PartIR } from './parts';

export interface CircuitSolution {
  V: Record<string, number>;
  I: Record<string, number>;
  short: boolean;
  scope: Scope;
}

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

export function solveScene(objects: SceneObject[], scope: Scope): CircuitSolution {
  const parts = objects.filter(isPart);
  const live = parts.filter((p) => visible(p, scope));
  const elements = live.map((p) => element(p, scope)).filter((e) => e !== null);
  const solved = solveCircuit(elements);

  const I: Record<string, number> = {};
  for (const p of parts) {
    const i = solved.I[p.id] ?? 0;
    I[p.id] = p.kind === 'battery' ? -i : i;
  }

  const potential = (pt: [number, number]) => solved.V[nodeKey(pt)] ?? NaN;
  const out: Scope = { short: solved.short };
  const batteries = live.filter((p) => p.kind === 'battery');
  for (const p of parts) {
    if (isAutoId(p.id)) continue;
    if (p.kind === 'node') {
      out[`V_${p.id}`] = clean(potential(p.from));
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
    const bat = batteries[0];
    const i = bat ? Math.abs(I[bat.id]) : 0;
    out.Req =
      bat && !solved.short && i > 1e-12
        ? clean(evalNumber(bat.emf ?? 0, scope) / i - rinOf(bat, scope))
        : Infinity;
  }

  return { V: solved.V, I, short: solved.short, scope: out };
}

export function partPower(solved: CircuitSolution, p: PartIR): number {
  if (solved.short) return NaN;
  const drop = Math.abs((solved.V[nodeKey(p.from)] ?? NaN) - (solved.V[nodeKey(p.to)] ?? NaN));
  return Number.isFinite(drop) ? drop * Math.abs(solved.I[p.id] ?? 0) : 0;
}

export interface CircuitReference {
  vmax: number;
  full: Record<string, number>;
  degree: Record<string, number>;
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
  const allClosed = { ...init };
  for (const p of parts) if (p.kind === 'switch' && p.bind) allClosed[p.bind] = true;
  const brightest = lampPower(init) || lampPower(allClosed) || 1;

  const full: Record<string, number> = {};
  for (const p of parts) if (p.kind === 'lamp') full[p.id] = p.full ?? brightest;
  const degree: Record<string, number> = {};
  for (const p of parts) {
    if (p.kind === 'node') continue;
    for (const pt of [p.from, p.to]) degree[nodeKey(pt)] = (degree[nodeKey(pt)] ?? 0) + 1;
  }
  return { vmax, full, degree };
}
