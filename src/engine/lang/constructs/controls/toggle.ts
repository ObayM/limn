import type { Stmt } from '../../ast';
import { known, propStr } from '../../emit/helpers';
import type { CompileScope } from '../../emit/helpers';
import type { EmitCtx } from '../../emit/ctx';

export function emitToggle(
  s: Extract<Stmt, { k: 'toggle' }>,
  cScope: CompileScope,
  ctx: EmitCtx
): void {
  known('toggle', s.props, s.ln);
  const ctrl: any = { as: 'toggle', bind: ctx.bindTo(s.bind, 'toggle', s.ln) };
  const label = propStr(s.props, 'label', cScope);
  if (label) ctrl.label = label;
  ctx.ir.controls.push(ctrl);
}
