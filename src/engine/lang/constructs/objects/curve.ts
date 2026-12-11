import type { Stmt } from '../../ast';
import { MAX_CURVE_STEPS } from '@/engine/ir/schema';
import { BUILTINS } from '@/engine/expr';
import { CompileError } from '../../errors';
import { cNum, asIR, evalId, known, propNum } from '../../emit/helpers';
import type { CompileScope } from '../../emit/helpers';
import type { EmitCtx } from '../../emit/ctx';
import type { ParserCtx } from '../../parse/ctx';

export function emitCurve(
  s: Extract<Stmt, { k: 'curve' }>,
  cScope: CompileScope,
  ctx: EmitCtx
): void {
  known('curve', s.props, s.ln);
  ctx.fits('curve', s.props, s.ln);
  const id = evalId(s.id, cScope, s.ln);
  const obj: any = { id, type: 'curve' };
  if (s.expr.k === 'tuple') {
    // parametric: (x(t), y(t)) traced over t in [start, end]
    if (s.expr.items.length !== 2)
      throw new CompileError('a parametric curve is (x, y) — two components', s.ln);
    obj.xExpr = ctx.lowerR(s.expr.items[0], cScope, s.ln, ['t']);
    obj.yExpr = ctx.lowerR(s.expr.items[1], cScope, s.ln, ['t']);
    const t = s.props.get('t');
    if (!t || t === true || t.k !== 'list' || t.items.length < 2)
      throw new CompileError('a parametric curve needs t: [start, end]', s.ln);
    obj.tDomain = [cNum(t.items[0], cScope, s.ln), cNum(t.items[1], cScope, s.ln)];
    const steps = propNum(s.props, 'steps', s.ln, cScope);
    if (steps != null) {
      if (!Number.isInteger(steps) || steps < 2 || steps > MAX_CURVE_STEPS)
        throw new CompileError(
          `steps: must be a whole number from 2 to ${MAX_CURVE_STEPS}, got ${steps}`,
          s.ln
        );
      obj.tSteps = steps;
    }
  } else {
    obj.expr = ctx.lowerR(s.expr, cScope, s.ln, ['x']);
    if (!ctx.repeatVars.length && !(id in BUILTINS) && !ctx.fns.has(id))
      ctx.fns.set(id, { body: asIR(obj.expr), kind: 'curve' });
  }
  const where = s.props.get('where');
  if (where && where !== true) obj.where = asIR(ctx.lowerR(where, cScope, s.ln, ['x']));
  const label = s.props.get('label');
  if (label !== undefined) {
    if (label === true || label.k !== 'str')
      throw new CompileError('curve label: needs a string, like label: "f(x)"', s.ln);
    obj.label = ctx.shownText(label, cScope, s.ln);
  }
  ctx.applyCommon(obj, s.props, cScope, s.ln);
  ctx.ir.objects.push(obj);
}

export function parseCurve(p: ParserCtx, ln: number): Stmt {
  p.eat('IDENT', 'curve');
  const id = p.parseId();
  p.eat('ASSIGN');
  const expr = p.parseExpr();
  const props = p.parsePropsBlock();
  p.endStmt();
  return { k: 'curve', id, expr, props, ln };
}
