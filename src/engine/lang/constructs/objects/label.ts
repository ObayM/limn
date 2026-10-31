import type { Stmt, Expr } from '../../ast';
import { CompileError } from '../../errors';
import { evalId, known, propNum } from '../../emit/helpers';
import type { CompileScope } from '../../emit/helpers';
import type { EmitCtx } from '../../emit/ctx';
import { fillMolecules } from '../chem/molecule';
import { fillOrbitals } from '../chem/orbitals';
import type { ParserCtx } from '../../parse/ctx';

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
  const written =
    s.text.k === 'str' && s.text.v.includes('{')
      ? {
          ...s.text,
          v: fillOrbitals(
            fillMolecules(s.text.v, s.props.has('tex'), ctx, s.ln),
            s.props.has('tex'),
            ctx,
            s.ln
          ),
        }
      : s.text;
  const text = ctx.shownText(written, cScope, s.ln);
  known('label', s.props, s.ln);
  ctx.fits('label', s.props, s.ln);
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

export function parseLabel(p: ParserCtx, ln: number): Stmt {
  p.eat('IDENT', 'label');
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
  return { k: 'label', id, at, text, props, ln };
}
