import type { Stmt } from '../../ast';
import { CompileError } from '../../errors';
import { cNum } from '../../emit/helpers';
import type { CompileScope } from '../../emit/helpers';
import type { EmitCtx } from '../../emit/ctx';

export function emitRepeat(
  s: Extract<Stmt, { k: 'repeat_s' }>,
  cScope: CompileScope,
  ctx: EmitCtx
): void {
  const startV = cNum(s.start, cScope, s.ln);
  if (startV !== 0) throw new CompileError('repeat range must start at 0', s.ln);
  if (ctx.repeatVars.includes(s.var))
    throw new CompileError(
      `repeat variable "${s.var}" is already used by an enclosing repeat`,
      s.ln
    );
  const count = ctx.lowerR(s.count, cScope, s.ln);

  const savedObjects = ctx.ir.objects;
  const savedRepeatVars = ctx.repeatVars;
  ctx.ir.objects = [];
  ctx.repeatVars = [...ctx.repeatVars, s.var];
  ctx.run(s.body, cScope);
  const body = ctx.ir.objects;
  ctx.ir.objects = savedObjects;
  ctx.repeatVars = savedRepeatVars;

  if (!body.length) throw new CompileError('repeat body has no objects', s.ln);
  ctx.ir.objects.push({
    id: `__repeat_${ctx.autoLabelId++}`,
    type: 'repeat',
    var: s.var,
    count,
    body,
  });
}
