import type { Stmt } from '../../ast';
import { CompileError } from '../../errors';
import { known, propStr } from '../../emit/helpers';
import type { CompileScope } from '../../emit/helpers';
import type { EmitCtx } from '../../emit/ctx';
import type { ParserCtx } from '../../parse/ctx';

export function emitPicker(
  s: Extract<Stmt, { k: 'picker' }>,
  cScope: CompileScope,
  ctx: EmitCtx
): void {
  known('picker', s.props, s.ln);
  const bind = ctx.bindTo(s.bind, 'picker', s.ln);
  const choice = ctx.ir.state[bind];
  if (choice.type !== 'enum') {
    throw new CompileError(`picker binds "${bind}" but it isn't a choice state`, s.ln);
  }
  const ctrl: any = { as: 'picker', bind };
  const label = propStr(s.props, 'label', cScope);
  if (label) ctrl.label = label;
  const labels = s.props.get('labels');
  if (labels !== undefined) {
    const texts =
      labels !== true && labels.k === 'list'
        ? labels.items.map((e) => (e.k === 'str' && e.v.trim() ? e.v : null))
        : [];
    if (texts.length !== choice.options.length || texts.includes(null))
      throw new CompileError(
        `labels: needs one string for each of the ${choice.options.length} options of "${bind}", in order`,
        s.ln
      );
    ctrl.labels = texts;
  }
  ctx.ir.controls.push(ctrl);
}

export function parsePicker(p: ParserCtx, ln: number): Stmt {
  p.eat('IDENT', 'picker');
  const bind = p.eatIdent();
  const props = p.parsePropsBlock();
  p.endStmt();
  return { k: 'picker', bind, props, ln };
}
