import type { Stmt, Expr } from '../../ast';
import { CompileError } from '../../errors';
import { cNum } from '../../emit/helpers';
import type { CompileScope } from '../../emit/helpers';
import type { EmitCtx } from '../../emit/ctx';
import type { ParserCtx } from '../../parse/ctx';

const liveRange = (name: string) =>
  `a for range is fixed when the lesson compiles, and "${name}" changes as the scene runs; use repeat for a count that follows the scene`;

export function emitFor(
  s: Extract<Stmt, { k: 'for_s' }>,
  cScope: CompileScope,
  ctx: EmitCtx
): void {
  const startV = cNum(s.start, cScope, s.ln, liveRange);
  const endV = cNum(s.end, cScope, s.ln, liveRange);
  const stepV = s.step ? cNum(s.step, cScope, s.ln, liveRange) : 1;
  if (!(stepV > 0)) throw new CompileError('range step must be > 0', s.ln);
  let count = 0;
  for (let v = startV; v < endV - 1e-9; v += stepV) {
    if (++count > 5000) throw new CompileError('range exceeded 5000 iterations', s.ln);
    const iterScope = { ...cScope, [s.var]: Math.round(v * 1e9) / 1e9 };
    ctx.run(s.body, iterScope);
  }
}

export function parseFor(p: ParserCtx, ln: number): Stmt {
  p.eat('IDENT', 'for');
  const varName = p.eatIdent();
  p.eat('IDENT', 'in');
  p.eat('IDENT', 'range');
  p.eat('LP');
  const start = p.parseExpr();
  p.eat('COMMA');
  const end = p.parseExpr();
  let step: Expr | null = null;
  if (p.check('COMMA')) {
    p.pos++;
    step = p.parseExpr();
  }
  p.eat('RP');
  const body = p.parseBraceBlock();
  return { k: 'for_s', var: varName, start, end, step, body, ln };
}
