import type { Stmt } from '../../ast';
import { CompileError } from '../../errors';
import { evalId, known, propNum } from '../../emit/helpers';
import type { CompileScope } from '../../emit/helpers';
import type { EmitCtx } from '../../emit/ctx';

export function emitLabel(
  s: Extract<Stmt, { k: 'label' }>,
  cScope: CompileScope,
  ctx: EmitCtx
): void {
  const id = s.id ? evalId(s.id, cScope, s.ln) : `__lbl_${ctx.autoLabelId++}`;
  if (s.at.k !== 'tuple' || s.at.items.length < 2) {
    throw new CompileError('label at needs a (x, y) position', s.ln);
  }
  const x = ctx.lowerR(s.at.items[0], cScope, s.ln);
  const y = ctx.lowerR(s.at.items[1], cScope, s.ln);
  const text = ctx.shownText(s.text, cScope, s.ln);
  known('label', s.props, s.ln);
  const obj: any = { id, type: 'label', x, y, text };
  const size = propNum(s.props, 'size', s.ln, cScope);
  if (size != null) obj.fontSize = size;
  const anchor = s.props.get('anchor');
  if (anchor !== undefined) {
    if (anchor === true || anchor.k !== 'id' || !['start', 'middle', 'end'].includes(anchor.name))
      throw new CompileError('anchor must be start, middle, or end', s.ln);
    obj.anchor = anchor.name;
  }
  if (s.props.has('tex')) obj.tex = true;
  ctx.applyCommon(obj, s.props, cScope, s.ln);
  ctx.ir.objects.push(obj);
}
