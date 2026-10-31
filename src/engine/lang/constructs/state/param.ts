import type { Stmt } from '../../ast';
import { CompileError } from '../../errors';
import { cNum, lower, known, propNum } from '../../emit/helpers';
import type { CompileScope } from '../../emit/helpers';
import type { EmitCtx } from '../../emit/ctx';
import type { ParserCtx } from '../../parse/ctx';

export function emitParam(
  s: Extract<Stmt, { k: 'param' }>,
  cScope: CompileScope,
  ctx: EmitCtx
): void {
  known('param', s.props, s.ln);
  const init = cNum(s.init, cScope, s.ln);
  const varDef: any = { type: 'number', init };
  const range = s.props.get('range');
  if (range && range !== true && range.k === 'list' && range.items.length >= 2) {
    varDef.min = cNum(range.items[0], cScope, s.ln);
    varDef.max = cNum(range.items[1], cScope, s.ln);
  }
  const step = propNum(s.props, 'step', s.ln, cScope);
  if (step != null) varDef.step = step;
  if (s.props.get('keep') === true) varDef.keep = true;
  const clock = s.props.get('clock');
  const wrap = propNum(s.props, 'wrap', s.ln, cScope);
  if (clock === undefined && wrap != null)
    throw new CompileError(
      'wrap: only means something with clock:, like param ph = 0 { clock: 1, wrap: 1 }',
      s.ln
    );
  if (clock !== undefined) {
    if (clock === true)
      throw new CompileError(
        'clock: needs a rate per second, like clock: 0.5 or clock: speed',
        s.ln
      );
    const fixed = ['range', 'step', 'keep'].find((k) => s.props.has(k));
    if (fixed)
      throw new CompileError(
        `"${s.name}" is a clock and moves on its own, so it takes no ${fixed === 'keep' ? 'keep' : `${fixed}:`}`,
        s.ln
      );
    varDef.clock = ctx.link.stateOnly ? lower(clock, cScope) : ctx.lowerR(clock, cScope, s.ln);
    if (wrap != null) {
      if (!(wrap > 0)) throw new CompileError(`wrap: has to be above 0, got ${wrap}`, s.ln);
      if (init < 0 || init >= wrap)
        throw new CompileError(
          `"${s.name}" starts at ${init}, outside [0, ${wrap}) where wrap: keeps it`,
          s.ln
        );
      varDef.wrap = wrap;
    }
  }
  ctx.declare(s.name, varDef, s.ln);
}

export function parseParam(p: ParserCtx, ln: number): Stmt {
  p.eat('IDENT', 'param');
  const name = p.eatIdent();
  p.eat('ASSIGN');
  const init = p.parseExpr();
  const props = p.parsePropsBlock();
  p.endStmt();
  return { k: 'param', name, init, props, ln };
}
