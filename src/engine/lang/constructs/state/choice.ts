import type { Stmt } from '../../ast';
import { CompileError } from '../../errors';
import { known } from '../../emit/helpers';
import type { CompileScope } from '../../emit/helpers';
import type { EmitCtx } from '../../emit/ctx';
import type { ParserCtx } from '../../parse/ctx';

export function emitChoice(
  s: Extract<Stmt, { k: 'choice_d' }>,
  _cScope: CompileScope,
  ctx: EmitCtx
): void {
  known('choice', s.props, s.ln);
  if (s.init.k !== 'str') throw new CompileError('choice init must be a string literal', s.ln);
  const optsExpr = s.props.get('options');
  if (!optsExpr || optsExpr === true || optsExpr.k !== 'list' || !optsExpr.items.length) {
    throw new CompileError('choice needs options: [...]', s.ln);
  }
  const options = optsExpr.items.map((item) => {
    if (item.k !== 'str') throw new CompileError('choice options must be strings', s.ln);
    return item.v;
  });
  if (!options.includes(s.init.v)) {
    throw new CompileError(`choice init "${s.init.v}" is not in options`, s.ln);
  }
  ctx.declare(s.name, { type: 'enum', init: s.init.v, options }, s.ln);
}

export function parseChoice(p: ParserCtx, ln: number): Stmt {
  p.eat('IDENT', 'choice');
  const name = p.eatIdent();
  p.eat('ASSIGN');
  const init = p.parseExpr();
  const props = p.parsePropsBlock();
  p.endStmt();
  return { k: 'choice_d', name, init, props, ln };
}
