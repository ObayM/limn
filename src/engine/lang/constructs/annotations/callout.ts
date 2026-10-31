import type { Stmt, Expr } from '../../ast';
import { CompileError } from '../../errors';
import { evalId, known, propNum } from '../../emit/helpers';
import type { CompileScope } from '../../emit/helpers';
import type { EmitCtx } from '../../emit/ctx';
import type { ParserCtx } from '../../parse/ctx';

export function emitCallout(
  s: Extract<Stmt, { k: 'pointer' }>,
  cScope: CompileScope,
  ctx: EmitCtx
): void {
  ctx.fits('callout', s.props, s.ln);
  known('callout', s.props, s.ln);
  const id = s.id ? evalId(s.id, cScope, s.ln) : `__note_${ctx.autoLabelId++}`;
  const [x, y] = ctx.lowerPairR(s.at, cScope, s.ln);
  const to = s.props.get('to');
  if (!to || to === true) throw new CompileError('callout needs a to: (x, y) point', s.ln);
  const [tx, ty] = ctx.lowerPairR(to, cScope, s.ln);
  const obj: any = { id, type: 'callout', x, y, tx, ty };
  obj.text = ctx.shownText(s.text, cScope, s.ln);
  const size = propNum(s.props, 'size', s.ln, cScope);
  if (size != null) obj.fontSize = size;
  ctx.applyCommon(obj, s.props, cScope, s.ln);
  ctx.ir.objects.push(obj);
}

export function parsePointer(p: ParserCtx, ln: number): Stmt {
  p.eat('IDENT', 'callout');
  let id: Expr | null = null;
  if ((p.check('IDENT') && p.tokens[p.pos].raw !== 'at') || p.check('FSTR') || p.check('STR')) {
    id = p.parseId();
  }
  p.eat('IDENT', 'at');
  const at = p.parseExpr();
  p.eat('ASSIGN');
  const text = p.parseExpr();
  const props = p.parsePropsBlock();
  p.endStmt();
  return { k: 'pointer', id, at, text, props, ln };
}
