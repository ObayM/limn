import type { Stmt } from '../../ast';
import { CompileError } from '../../errors';
import { evalId, known, propNum } from '../../emit/helpers';
import type { CompileScope } from '../../emit/helpers';
import type { EmitCtx } from '../../emit/ctx';

export function emitCallout(
  s: Extract<Stmt, { k: 'pointer' }>,
  cScope: CompileScope,
  ctx: EmitCtx
): void {
  ctx.flatOnly('callout', s.ln);
  const id = s.id ? evalId(s.id, cScope, s.ln) : `__note_${ctx.autoLabelId++}`;
  const [x, y] = ctx.lowerPairR(s.at, cScope, s.ln);
  const to = s.props.get('to');
  if (!to || to === true) throw new CompileError('callout needs a to: (x, y) point', s.ln);
  const [tx, ty] = ctx.lowerPairR(to, cScope, s.ln);
  known('callout', s.props, s.ln);
  const obj: any = { id, type: 'callout', x, y, tx, ty };
  obj.text = ctx.shownText(s.text, cScope, s.ln);
  const size = propNum(s.props, 'size', s.ln, cScope);
  if (size != null) obj.fontSize = size;
  ctx.applyCommon(obj, s.props, cScope, s.ln);
  ctx.ir.objects.push(obj);
}
