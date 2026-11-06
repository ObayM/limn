import type { SceneIR, SceneObject } from '@/engine/ir/types';
import { evalExpr } from '@/engine/expr';
import { CompileError } from '../../errors';
import { circuitNames, endsOf, isAutoId, isPart, legsOf, nodeKey } from '@/engine/circuit/parts';
import type { PartIR } from '@/engine/circuit/parts';
import { notDefined, irNames } from '../../emit/helpers';

export const CIRCUIT_NAME = /^([IVP]_\w+|Req(_\w+)?|short(_\w+)?)$/;

function describePart(p: PartIR): string {
  if (!isAutoId(p.id)) return `${p.kind} ${p.id}`;
  return `the ${p.kind} from (${p.from.join(', ')}) to (${p.to.join(', ')})`;
}

function strictlyInside(pt: number[], a: number[], b: number[]): boolean {
  const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
  const [px, py] = [pt[0] - a[0], pt[1] - a[1]];
  const len2 = dx * dx + dy * dy;
  if (Math.abs(dx * py - dy * px) > 1e-9 * Math.sqrt(len2)) return false;
  const t = (px * dx + py * dy) / len2;
  return t > 1e-9 && t < 1 - 1e-9;
}

const MAX_LAYOUTS = 256;

function neverTogether(p: PartIR, q: PartIR, state: SceneIR['state']): boolean {
  const [a, b] = [p.visibleIf, q.visibleIf];
  if (!a || !b || typeof a === 'string' || typeof b === 'string') return false;
  const names = [...new Set([...irNames(a), ...irNames(b)])];
  const values: (boolean | string)[][] = [];
  for (const n of names) {
    const v = state[n];
    if (v?.type === 'boolean') values.push([false, true]);
    else if (v?.type === 'enum') values.push(v.options);
    else return false;
  }
  if (values.reduce((total, vs) => total * vs.length, 1) > MAX_LAYOUTS) return false;
  const pick = new Array(names.length).fill(0);
  for (;;) {
    const scope = Object.fromEntries(names.map((n, i) => [n, values[i][pick[i]]]));
    try {
      if (evalExpr(a, scope as never) && evalExpr(b, scope as never)) return false;
    } catch {
      return false;
    }
    let i = 0;
    while (i < pick.length && ++pick[i] === values[i].length) pick[i++] = 0;
    if (i === pick.length) return true;
  }
}

export function checkCircuit(
  ir: { state: SceneIR['state']; objects: SceneObject[] },
  refs: { name: string; ln: number }[],
  lines: Map<object, number>,
  many = false
) {
  const parts = ir.objects.filter(isPart);
  const ln = (p: PartIR) => lines.get(p);
  if (!parts.some((p) => p.kind === 'battery'))
    throw new CompileError('a circuit needs a battery', parts.length ? ln(parts[0]) : undefined);
  const seen = new Set<string>();
  for (const p of parts) {
    if (isAutoId(p.id)) continue;
    if (seen.has(p.id)) throw new CompileError(`two parts are called "${p.id}"`, ln(p));
    seen.add(p.id);
  }
  const names = circuitNames(ir.objects, many);
  for (const n of names)
    if (n in ir.state)
      throw new CompileError(`"${n}" is worked out from the circuit, so it can't also be state`);
  for (const r of refs)
    if (!names.includes(r.name))
      throw new CompileError(notDefined(r.name, [...names, ...Object.keys(ir.state)]), r.ln);

  const segs = parts.filter((p) => p.kind !== 'node');
  const ends = new Map<string, number>();
  for (const p of segs)
    for (const pt of endsOf(p)) ends.set(nodeKey(pt), (ends.get(nodeKey(pt)) ?? 0) + 1);
  for (const p of parts) {
    if (p.kind === 'node') {
      if (!ends.has(nodeKey(p.from)))
        throw new CompileError(
          `node ${p.id} at (${p.from.join(', ')}) is not where any parts meet`,
          ln(p)
        );
      continue;
    }
    for (const pt of endsOf(p)) {
      const through = segs.find(
        (q) =>
          q !== p &&
          !neverTogether(p, q, ir.state) &&
          legsOf(q).some(([a, b]) => strictlyInside(pt, a, b))
      );
      if (through)
        throw new CompileError(
          `${describePart(p)} ends at (${pt.join(', ')}), in the middle of ${describePart(through)}; split that at (${pt.join(', ')}) so they join`,
          ln(p)
        );
      if (ends.get(nodeKey(pt)) === 1)
        throw new CompileError(`${describePart(p)} has a loose end at (${pt.join(', ')})`, ln(p));
    }
  }
}
