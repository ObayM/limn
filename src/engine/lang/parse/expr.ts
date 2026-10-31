import type { TT } from '../tokens';
import type { Expr } from '../ast';
import { CompileError } from '../errors';
import type { ParserCtx } from './ctx';

export function parseArrow(p: ParserCtx): Expr {
  const l = parseOr(p);
  if (p.check('ARROW')) {
    p.pos++;
    return { k: 'arrow', from: l, to: parseOr(p) };
  }
  return l;
}

export function parseOr(p: ParserCtx): Expr {
  let l = parseAnd(p);
  while (p.at('or')) {
    p.pos++;
    l = { k: 'bin', op: 'or', l, r: parseAnd(p) };
  }
  return l;
}

export function parseAnd(p: ParserCtx): Expr {
  let l = parseNot(p);
  while (p.at('and')) {
    p.pos++;
    l = { k: 'bin', op: 'and', l, r: parseNot(p) };
  }
  return l;
}

export function parseNot(p: ParserCtx): Expr {
  if (p.at('not')) {
    p.pos++;
    return { k: 'un', op: 'not', e: parseNot(p) };
  }
  return parseCmp(p);
}

export function parseCmp(p: ParserCtx): Expr {
  const l = parseAdd(p);
  const ops: Record<TT, string> = {
    EQ: '==',
    NEQ: '!=',
    LT: '<',
    LTE: '<=',
    GT: '>',
    GTE: '>=',
  } as any;
  const op = ops[p.peek().type as TT];
  if (op) {
    p.pos++;
    return { k: 'bin', op, l, r: parseAdd(p) };
  }
  return l;
}

export function parseAdd(p: ParserCtx): Expr {
  let l = parseMul(p);
  while (p.check('PLUS') || p.check('MINUS')) {
    const op = p.tokens[p.pos++].raw;
    l = { k: 'bin', op, l, r: parseMul(p) };
  }
  return l;
}

export function parseMul(p: ParserCtx): Expr {
  let l = parseUnary(p);
  while (p.check('STAR') || p.check('SLASH') || p.check('PCT')) {
    const op = p.tokens[p.pos++].raw;
    l = { k: 'bin', op, l, r: parseUnary(p) };
  }
  return l;
}

export function parseUnary(p: ParserCtx): Expr {
  if (p.check('MINUS') || p.check('PLUS')) {
    const op = p.tokens[p.pos++].raw;
    return { k: 'un', op, e: parsePow(p) };
  }
  return parsePow(p);
}

export function parsePow(p: ParserCtx): Expr {
  const l = parsePostfix(p);
  if (p.check('CARET')) {
    p.pos++;
    return { k: 'bin', op: '^', l, r: parseUnary(p) };
  }
  return l;
}

export function parsePostfix(p: ParserCtx): Expr {
  let l = parsePrimary(p);
  while (p.check('LP')) {
    if (l.k !== 'id') break;
    p.pos++;
    const args: Expr[] = [];
    while (!p.check('RP') && !p.check('EOF')) {
      args.push(p.parseExpr());
      if (!p.check('RP')) p.eat('COMMA');
    }
    p.eat('RP');
    l = { k: 'call', fn: l.name, args };
  }
  if (p.check('DOT')) {
    const t = p.peek();
    throw new CompileError(
      'member access ("a.b") is not supported — positions are expressions of state',
      t.line,
      t.col
    );
  }
  return l;
}

export function parsePrimary(p: ParserCtx): Expr {
  const t = p.tokens[p.pos];

  if (t.type === 'NUM') {
    p.pos++;
    return { k: 'num', v: parseFloat(t.raw) };
  }

  if (t.type === 'STR') {
    p.pos++;
    return { k: 'str', v: t.raw, fstr: false };
  }

  if (t.type === 'FSTR') {
    p.pos++;
    return { k: 'str', v: t.raw, fstr: true };
  }

  if (t.type === 'IDENT') {
    if (t.raw === 'true') {
      p.pos++;
      return { k: 'bool', v: true };
    }
    if (t.raw === 'false') {
      p.pos++;
      return { k: 'bool', v: false };
    }
    if (t.raw === 'None') {
      // used to silently become Infinity, which made baffling off-screen geometry
      throw new CompileError('"None" is not supported — omit the prop instead', t.line, t.col);
    }
    p.pos++;
    return { k: 'id', name: t.raw };
  }

  if (t.type === 'LP') {
    p.pos++;
    if (p.check('RP')) {
      p.pos++;
      return { k: 'tuple', items: [] };
    }
    const first = p.parseExpr();
    if (p.check('COMMA')) {
      p.pos++;
      const items = [first];
      while (!p.check('RP') && !p.check('EOF')) {
        items.push(p.parseExpr());
        if (!p.check('RP')) p.eat('COMMA');
      }
      p.eat('RP');
      return { k: 'tuple', items };
    }
    p.eat('RP');
    return first;
  }

  if (t.type === 'LB') {
    p.pos++;
    const items: Expr[] = [];
    while (!p.check('RB') && !p.check('EOF')) {
      items.push(p.parseExpr());
      if (!p.check('RB')) p.eat('COMMA');
    }
    p.eat('RB');
    return { k: 'list', items };
  }

  if (t.type === 'LC') {
    p.pos++;
    p.skipNL();
    const entries: [string, Expr][] = [];
    while (!p.check('RC') && !p.check('EOF')) {
      const key = p.eatIdent();
      p.eat('COLON');
      entries.push([key, p.parseExpr()]);
      if (p.check('COMMA')) p.pos++;
      p.skipNL();
    }
    p.eat('RC');
    return { k: 'dict', entries };
  }

  throw new CompileError(`unexpected token "${t.raw}" (${t.type})`, t.line, t.col);
}
