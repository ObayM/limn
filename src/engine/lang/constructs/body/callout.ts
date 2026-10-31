import type { PropMap, Stmt, CalloutTone } from '../../ast';
import { CompileError } from '../../errors';
import type { ParserCtx } from '../../parse/ctx';

export function parseCallout(p: ParserCtx, ln: number): Stmt {
  const tone = p.eatIdent() as CalloutTone;
  const title = p.check('STR') || p.check('FSTR') ? p.eatStr() : null;
  p.eat('LC');
  p.skipNL();
  const props: PropMap = new Map();
  const parts: string[] = [];
  while (!p.check('RC') && !p.check('EOF')) {
    if (p.check('PROSE')) {
      parts.push(p.peek().raw);
      p.pos++;
      p.skipNL();
    } else if (p.check('IDENT') && p.peek().raw === 'source') {
      p.eatIdent();
      p.eat('COLON');
      props.set('source', p.parseExpr());
      p.endStmt();
    } else {
      const t = p.peek();
      const what = t.type === 'IDENT' ? `"${t.raw}"` : t.type;
      throw new CompileError(
        `unexpected ${what} in ${tone}; it holds > lines and an optional source:`,
        t.line,
        t.col
      );
    }
  }
  p.eat('RC');
  p.skipNL();
  return { k: 'callout', tone, title, props, text: parts.join('\n'), ln };
}
