import type { Stmt } from '../../ast';
import { known, propNum, propStr } from '../../emit/helpers';
import type { CompileScope } from '../../emit/helpers';
import type { EmitCtx } from '../../emit/ctx';
import type { ParserCtx } from '../../parse/ctx';

export function emitStepper(
  s: Extract<Stmt, { k: 'stepper' }>,
  cScope: CompileScope,
  ctx: EmitCtx
): void {
  known('stepper', s.props, s.ln);
  const ctrl: any = { as: 'stepper', bind: ctx.bindTo(s.bind, 'stepper', s.ln) };
  const label = propStr(s.props, 'label', cScope);
  const step = propNum(s.props, 'step', s.ln, cScope);
  if (label) ctrl.label = label;
  if (step != null) ctrl.step = step;
  ctx.ir.controls.push(ctrl);
}

export function parseStepper(p: ParserCtx, ln: number): Stmt {
  p.eat('IDENT', 'stepper');
  const bind = p.eatIdent();
  const props = p.parsePropsBlock();
  p.endStmt();
  return { k: 'stepper', bind, props, ln };
}
