import type { Stmt } from '../../ast';
import { CompileError } from '../../errors';
import { cNum } from '../../emit/helpers';
import type { CompileScope } from '../../emit/helpers';
import type { EmitCtx } from '../../emit/ctx';

export function emitFor(
  s: Extract<Stmt, { k: 'for_s' }>,
  cScope: CompileScope,
  ctx: EmitCtx
): void {
  const startV = cNum(s.start, cScope, s.ln);
  const endV = cNum(s.end, cScope, s.ln);
  const stepV = s.step ? cNum(s.step, cScope, s.ln) : 1;
  if (!(stepV > 0)) throw new CompileError('range step must be > 0', s.ln);
  let count = 0;
  for (let v = startV; v < endV - 1e-9; v += stepV) {
    if (++count > 5000) throw new CompileError('range exceeded 5000 iterations', s.ln);
    const iterScope = { ...cScope, [s.var]: Math.round(v * 1e9) / 1e9 };
    ctx.run(s.body, iterScope);
  }
}
