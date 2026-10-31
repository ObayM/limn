import type { Stmt, SpanKind } from '../../ast';
import { evalId, known, propNum, propStr } from '../../emit/helpers';
import type { CompileScope } from '../../emit/helpers';
import type { EmitCtx } from '../../emit/ctx';
import { CompileError } from '../../errors';
import type { ParserCtx } from '../../parse/ctx';

export function emitSpan(
  s: Extract<Stmt, { k: 'span' }>,
  cScope: CompileScope,
  ctx: EmitCtx
): void {
  ctx.fits(s.kind, s.props, s.ln);
  const id = evalId(s.id, cScope, s.ln);
  const [x1, y1] = ctx.lowerPairR(s.from, cScope, s.ln);
  const [x2, y2] = ctx.lowerPairR(s.to, cScope, s.ln);
  known(s.kind, s.props, s.ln);
  const obj: any = { id, type: s.kind, x1, y1, x2, y2 };
  for (const key of ['label', 'run', 'rise']) {
    const text = propStr(s.props, key, cScope);
    if (text) obj[key] = ctx.liveText(text, cScope, s.ln);
  }
  for (const key of ['flip', 'over']) if (s.props.has(key)) obj[key] = true;
  for (const key of ['offset', 'pad', 'opacity']) {
    const n = propNum(s.props, key, s.ln, cScope);
    if (n != null) obj[key] = n;
  }
  ctx.applyCommon(obj, s.props, cScope, s.ln);
  ctx.ir.objects.push(obj);
}

export function parseSpan(p: ParserCtx, ln: number): Stmt {
  const kind = p.eatIdent() as SpanKind;
  const id = p.parseId();
  p.eat('ASSIGN');
  const e = p.parseExpr();
  if (e.k !== 'arrow') throw new CompileError(`${kind} must be (x1,y1) -> (x2,y2)`, ln);
  const props = p.parsePropsBlock();
  p.endStmt();
  return { k: 'span', kind, id, from: e.from, to: e.to, props, ln };
}
