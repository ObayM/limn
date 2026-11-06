import type { SceneObject } from '@/engine/ir/types';
import { CompileError } from '../../errors';
import { suggest } from '../../emit/helpers';
import type { EmitCtx } from '../../emit/ctx';
import { isMagnet, isProbe, isSource, isWire, magnetNames } from '@/engine/magnet/parts';

export const DEFAULT_LINES = 8;

export function checkMagnet(ctx: EmitCtx): void {
  const objects: SceneObject[] = ctx.ir.objects;
  const ln = (o: object) => ctx.lines.get(o);
  const named = objects.filter((o) => isSource(o) || isProbe(o));

  const seen = new Map<string, SceneObject>();
  for (const o of named) {
    if (seen.has(o.id)) throw new CompileError(`two things are called "${o.id}"`, ln(o));
    seen.set(o.id, o);
  }

  const perp = objects.filter((o) => isWire(o) && o.x2 === undefined);
  for (let i = 0; i < perp.length; i++)
    for (let j = 0; j < i; j++) {
      const [a, b] = [perp[j], perp[i]];
      if (!(isWire(a) && isWire(b))) continue;
      const same = (u: unknown, v: unknown) => typeof u === 'number' && u === v;
      if (same(a.x1, b.x1) && same(a.y1, b.y1))
        throw new CompileError(
          `wire ${b.id} is on top of wire ${a.id}; two wires through the page need different places`,
          ln(b)
        );
    }

  const names = magnetNames(objects);
  for (const n of names)
    if (n in ctx.ir.state)
      throw new CompileError(`"${n}" is worked out from the field, so it can't also be state`);
  if (new Set(names).size !== names.length)
    throw new CompileError('two readings have the same name; rename a wire or a probe');
  for (const r of ctx.derivedRefs)
    if (!names.includes(r.name))
      throw new CompileError(
        `"${r.name}" is not defined here${suggest(r.name, [...names, ...Object.keys(ctx.ir.state)])}`,
        r.ln
      );

  const count: number = ctx.ir.space.lines ?? DEFAULT_LINES;
  if (count === 0) return;
  const lines: SceneObject[] = [];
  for (const o of objects) {
    if (!((isWire(o) && o.x2 === undefined) || isMagnet(o))) continue;
    const id = `${o.id}_lines`;
    if (seen.has(id) || objects.some((q) => q.id === id))
      throw new CompileError(
        `"${id}" is the field lines of ${o.id}; give this another name`,
        ln(o)
      );
    lines.push({
      id,
      type: 'fieldlines',
      of: o.id,
      count,
      ...(o.visibleIf !== undefined && { visibleIf: o.visibleIf }),
    });
  }
  ctx.ir.objects.unshift(...lines);
}
