import type { Stmt } from '../../ast';
import { CompileError } from '../../errors';
import { evalId, known, propNum, propStr } from '../../emit/helpers';
import type { CompileScope } from '../../emit/helpers';
import type { EmitCtx } from '../../emit/ctx';
import type { ParserCtx } from '../../parse/ctx';

export function emitImage(
  s: Extract<Stmt, { k: 'image' }>,
  cScope: CompileScope,
  ctx: EmitCtx
): void {
  known('image', s.props, s.ln);
  ctx.fits('image', s.props, s.ln);
  const id = evalId(s.id, cScope, s.ln);
  const [x, y] = ctx.lowerPairR(s.pos, cScope, s.ln);
  const w = ctx.propLowerR(s.props, 'w', cScope, s.ln);
  const h = ctx.propLowerR(s.props, 'h', cScope, s.ln);
  if (w == null || h == null) throw new CompileError('image needs w: and h: props', s.ln);
  const src = propStr(s.props, 'src', cScope);
  if (!src) throw new CompileError('image needs a src: prop', s.ln);
  if (!/^(https?:\/\/|data:image\/|\/)/i.test(src)) {
    throw new CompileError(
      'image src must be an http(s) URL, a data:image/ URI, or a root-relative path',
      s.ln
    );
  }
  const alt = propStr(s.props, 'alt', cScope);
  if (!alt) throw new CompileError('image needs an alt: prop — describe what it shows', s.ln);
  const obj: any = { id, type: 'image', x, y, w, h, src, alt };
  const opacity = propNum(s.props, 'opacity', s.ln, cScope);
  if (opacity != null) obj.opacity = opacity;
  ctx.applyCommon(obj, s.props, cScope, s.ln);
  ctx.ir.objects.push(obj);
}

export function parseImage(p: ParserCtx, ln: number): Stmt {
  p.eat('IDENT', 'image');
  const id = p.parseId();
  p.eat('ASSIGN');
  const pos_ = p.parseExpr();
  const props = p.parsePropsBlock();
  p.endStmt();
  return { k: 'image', id, pos: pos_, props, ln };
}
