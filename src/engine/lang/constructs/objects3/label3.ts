import type { Stmt, Expr } from '../../ast';
import type { NumExpr } from '@/engine/expr';
import { CompileError } from '../../errors';
import { asIR, evalFstr, evalId, known, propNum } from '../../emit/helpers';
import type { CompileScope } from '../../emit/helpers';
import type { EmitCtx } from '../../emit/ctx';
import type { ParserCtx } from '../../parse/ctx';

export function emitLabel3(
  s: Extract<Stmt, { k: 'label3' }>,
  cScope: CompileScope,
  ctx: EmitCtx
): void {
  known('label3', s.props, s.ln);
  ctx.fits('label3', s.props, s.ln);
  const fixed = s.props.has('fixed');
  if (fixed && (s.at.k !== 'tuple' || s.at.items.length !== 2))
    throw new CompileError(
      'a fixed label3 sits at (u, v), fractions of the frame from its top-left corner',
      s.ln
    );
  const at: NumExpr[] = fixed
    ? ctx.lowerPairR(s.at, cScope, s.ln)
    : ctx.lowerTripleR(s.at, cScope, s.ln);
  if (fixed && at.some((f) => typeof f === 'number' && !(f >= 0 && f <= 1)))
    throw new CompileError('a fixed label3 takes fractions of the frame, from 0 to 1', s.ln);
  const [x, y, z] = at;
  const obj: any = {
    id: s.id ? evalId(s.id, cScope, s.ln) : `label3-${ctx.ir.objects.length}`,
    type: 'label3',
    x,
    y,
    ...(!fixed && { z }),
    ...(fixed && { fixed: true }),
    text:
      s.text.k === 'str'
        ? ctx.liveText(s.text.fstr ? evalFstr(s.text.v, cScope) : s.text.v, cScope, s.ln)
        : { parts: [asIR(ctx.lowerR(s.text, cScope, s.ln))] },
  };
  const fontSize = propNum(s.props, 'fontSize', s.ln, cScope);
  if (fontSize != null) obj.fontSize = fontSize;
  if (s.props.has('tex')) obj.tex = true;
  ctx.applyCommon(obj, s.props, cScope, s.ln);
  ctx.ir.objects.push(obj);
}

export function parseLabel3(p: ParserCtx, ln: number): Stmt {
  p.eat('IDENT', 'label3');
  let id: Expr | null = null;
  if (p.check('IDENT') && p.tokens[p.pos].raw !== 'at') {
    id = p.parseId();
  } else if (p.check('FSTR') || p.check('STR')) {
    id = p.parseId();
  }
  p.eat('IDENT', 'at');
  const at = p.parseExpr();
  p.eat('ASSIGN');
  const text = p.parseExpr();
  const props = p.parsePropsBlock();
  p.endStmt();
  return { k: 'label3', id, at, text, props, ln };
}
