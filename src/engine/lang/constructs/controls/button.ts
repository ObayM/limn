import type { Stmt } from '../../ast';
import { known, propNum, propStr, propDict } from '../../emit/helpers';
import type { CompileScope } from '../../emit/helpers';
import type { EmitCtx } from '../../emit/ctx';
import type { ParserCtx } from '../../parse/ctx';

export function emitButton(
  s: Extract<Stmt, { k: 'button' }>,
  cScope: CompileScope,
  ctx: EmitCtx
): void {
  known('button', s.props, s.ln);
  const ctrl: any = { as: 'button', label: s.label };
  const set = propDict(s.props, 'set', s.ln);
  const step = propDict(s.props, 'step', s.ln);
  const animate = propDict(s.props, 'animate', s.ln);
  const toggle = propStr(s.props, 'toggle', cScope);
  const dur = propNum(s.props, 'dur', s.ln, cScope);
  const ease = propStr(s.props, 'ease', cScope);
  for (const d of [set, step, animate]) {
    if (d) Object.keys(d).forEach((k) => ctx.bindTo(k, 'button', s.ln));
  }
  if (set) ctrl.set = set;
  if (step) ctrl.step = step;
  if (animate) ctrl.animate = animate;
  if (toggle) ctrl.toggle = ctx.bindTo(toggle, 'button toggle', s.ln);
  if (dur != null) ctrl.duration = dur;
  if (ease) ctrl.ease = ease;
  ctx.ir.controls.push(ctrl);
}

export function parseButton(p: ParserCtx, ln: number): Stmt {
  p.eat('IDENT', 'button');
  const label = p.eatStr();
  const props = p.parsePropsBlock();
  p.endStmt();
  return { k: 'button', label, props, ln };
}
