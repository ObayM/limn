import type { PropMap, Stmt } from '../../ast';
import { CompileError } from '../../errors';
import type { ParserCtx } from '../../parse/ctx';

export function parseLaw(p: ParserCtx, ln: number): Stmt {
  p.eat('IDENT', 'law');
  const name = p.eatStr();
  p.eat('LC');
  p.skipNL();
  const props: PropMap = new Map();
  const parts: string[] = [];
  while (!p.check('RC') && !p.check('EOF')) {
    if (p.check('PROSE')) {
      parts.push(p.peek().raw);
      p.pos++;
      p.skipNL();
    } else if (p.check('IDENT') && (p.peek().raw === 'tex' || p.peek().raw === 'units')) {
      const key = p.eatIdent();
      p.eat('COLON');
      props.set(key, p.parseExpr());
      p.endStmt();
    } else {
      const t = p.peek();
      const what = t.type === 'IDENT' ? `"${t.raw}"` : t.type;
      throw new CompileError(
        `unexpected ${what} in law; it holds tex:, an optional units: and > lines`,
        t.line,
        t.col
      );
    }
  }
  p.eat('RC');
  p.skipNL();
  return { k: 'law', name, props, text: parts.join('\n'), ln };
}
