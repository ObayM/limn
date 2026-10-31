import type { Stmt } from '../../ast';
import { CompileError } from '../../errors';
import { asIR, known } from '../../emit/helpers';
import type { CompileScope } from '../../emit/helpers';
import type { EmitCtx } from '../../emit/ctx';
import type { ParserCtx } from '../../parse/ctx';

export function emitMorph(
  s: Extract<Stmt, { k: 'morph' }>,
  cScope: CompileScope,
  ctx: EmitCtx
): void {
  known('morph', s.props, s.ln);
  const by = s.props.get('by');
  if (!by || by === true) throw new CompileError('morph needs by: <param from 0 to 1>', s.ln);
  ctx.morphs.push({ from: s.from, to: s.to, by: asIR(ctx.lowerR(by, cScope, s.ln)), ln: s.ln });
}

export function parseMorph(p: ParserCtx, ln: number): Stmt {
  p.eat('IDENT', 'morph');
  const from = p.eatIdent();
  p.eat('ARROW');
  const to = p.eatIdent();
  const props = p.parsePropsBlock();
  p.endStmt();
  return { k: 'morph', from, to, props, ln };
}
