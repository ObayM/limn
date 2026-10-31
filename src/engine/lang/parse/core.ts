import type { Token, TT } from '../tokens';
import type { Expr, PropMap, Stmt } from '../ast';
import { CompileError } from '../errors';
import type { ParserCtx } from './ctx';
import { parseArrow } from './expr';

export function makeParser(tokens: Token[], stmt: (p: ParserCtx) => Stmt | null): ParserCtx {
  const p = { tokens, pos: 0 } as ParserCtx;

  const peek = () => tokens[p.pos];
  const at = (raw: string) => tokens[p.pos].type === 'IDENT' && tokens[p.pos].raw === raw;
  const check = (type: TT) => tokens[p.pos].type === type;

  function eat(type: TT, raw?: string): Token {
    const t = tokens[p.pos];
    if (t.type !== type || (raw != null && t.raw !== raw)) {
      const got = t.type === 'IDENT' ? `"${t.raw}"` : t.type;
      const want = raw ? `"${raw}"` : type;
      throw new CompileError(`expected ${want}, got ${got}`, t.line, t.col);
    }
    p.pos++;
    return t;
  }

  const eatIdent = () => eat('IDENT').raw;
  const skipNL = () => {
    while (check('NL')) p.pos++;
  };

  function endStmt() {
    if (!check('NL') && !check('RC') && !check('EOF')) {
      const t = peek();
      throw new CompileError(`expected end of statement, got ${t.type} "${t.raw}"`, t.line, t.col);
    }
    skipNL();
  }

  function parseExpr(): Expr {
    return parseArrow(p);
  }

  // trailing `{ key: value, ... }` modifier block. optional — omit entirely if
  // there's nothing to configure. lines can be newline- or comma-separated (or both).
  function parsePropsBlock(): PropMap {
    const props: PropMap = new Map();
    if (!check('LC')) return props;
    p.pos++;
    skipNL();
    while (!check('RC') && !check('EOF')) {
      const key = eatIdent();
      if (check('COLON')) {
        p.pos++;
        props.set(key, parseExpr());
      } else {
        props.set(key, true);
      }
      if (check('COMMA')) p.pos++;
      skipNL();
    }
    eat('RC');
    return props;
  }

  function parseStmt(): Stmt | null {
    return stmt(p);
  }

  function parseBraceBlock(): Stmt[] {
    eat('LC');
    skipNL();
    const stmts: Stmt[] = [];
    while (!check('RC') && !check('EOF')) {
      const s = parseStmt();
      if (s) stmts.push(s);
      skipNL();
    }
    eat('RC');
    return stmts;
  }

  // --- lesson-level grammar -------------------------------------------------

  function parseNumber(): number {
    let sign = 1;
    if (check('MINUS')) {
      p.pos++;
      sign = -1;
    } else if (check('PLUS')) {
      p.pos++;
    }
    const t = eat('NUM');
    return sign * Number(t.raw);
  }

  function parseLiteralValue(): number | boolean | string {
    if (check('STR')) {
      return eatStr();
    }
    if (at('true')) {
      p.pos++;
      return true;
    }
    if (at('false')) {
      p.pos++;
      return false;
    }
    if (check('NUM') || check('MINUS') || check('PLUS')) {
      return parseNumber();
    }
    const t = peek();
    throw new CompileError(
      `expected number, boolean, or string, got ${t.type} "${t.raw}"`,
      t.line,
      t.col
    );
  }

  function unexpectedIn(where: string, holds: string): never {
    const t = peek();
    const what = t.type === 'IDENT' ? `"${t.raw}"` : t.type;
    throw new CompileError(`unexpected ${what} in ${where}; it holds ${holds}`, t.line, t.col);
  }

  // a bracketed list of strings: ["(", ")", "x", "+"]
  function parseStrList(): string[] {
    eat('LB');
    const out: string[] = [];
    while (!check('RB') && !check('EOF')) {
      out.push(eatStr());
      if (!check('RB')) eat('COMMA');
    }
    eat('RB');
    return out;
  }

  function parseId(): Expr {
    const t = tokens[p.pos];
    if (t.type === 'IDENT') {
      p.pos++;
      return { k: 'id', name: t.raw };
    }
    if (t.type === 'FSTR') {
      p.pos++;
      return { k: 'str', v: t.raw, fstr: true };
    }
    if (t.type === 'STR') {
      p.pos++;
      return { k: 'str', v: t.raw, fstr: false };
    }
    throw new CompileError(`expected object id, got ${t.type}`, t.line, t.col);
  }

  function eatStr(): string {
    const tok = tokens[p.pos];
    if (tok.type !== 'STR' && tok.type !== 'FSTR') {
      throw new CompileError(`expected string, got ${tok.type}`, tok.line, tok.col);
    }
    p.pos++;
    return tok.raw;
  }

  function parseBareExpr(): Expr {
    skipNL();
    const e = parseExpr();
    skipNL();
    if (!check('EOF')) {
      const t = peek();
      throw new CompileError(`unexpected "${t.raw}" after expression`, t.line, t.col);
    }
    return e;
  }

  Object.assign(p, {
    peek,
    at,
    check,
    eat,
    eatIdent,
    skipNL,
    endStmt,
    parseExpr,
    parsePropsBlock,
    parseBraceBlock,
    parseStmt,
    parseNumber,
    parseLiteralValue,
    unexpectedIn,
    parseStrList,
    parseId,
    eatStr,
    parseBareExpr,
  });

  return p;
}

// a standalone expression (f-string fragments, live text) has no statements in it
export function parseExprTokens(tokens: Token[]): Expr {
  return makeParser(tokens, () => null).parseBareExpr();
}
