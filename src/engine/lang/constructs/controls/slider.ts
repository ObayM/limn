import type { Stmt } from '../../ast';
import { known, propNum, propStr } from '../../emit/helpers';
import type { CompileScope } from '../../emit/helpers';
import type { EmitCtx } from '../../emit/ctx';

export function emitSlider(
  s: Extract<Stmt, { k: 'slider' }>,
  cScope: CompileScope,
  ctx: EmitCtx
): void {
  known('slider', s.props, s.ln);
  const ctrl: any = { as: 'slider', bind: ctx.bindTo(s.bind, 'slider', s.ln) };
  const label = propStr(s.props, 'label', cScope);
  if (label) ctrl.label = label;
  const min = propNum(s.props, 'min', s.ln, cScope);
  const max = propNum(s.props, 'max', s.ln, cScope);
  const step = propNum(s.props, 'step', s.ln, cScope);
  if (min != null) ctrl.min = min;
  if (max != null) ctrl.max = max;
  if (step != null) ctrl.step = step;
  ctx.ir.controls.push(ctrl);
}
