import type { Token, TT } from '../tokens';
import type { Expr, PropMap, Stmt } from '../ast';

export interface ParserCtx {
  tokens: Token[];
  pos: number;
  peek(): Token;
  at(raw: string): boolean;
  check(type: TT): boolean;
  eat(type: TT, raw?: string): Token;
  eatIdent(): string;
  skipNL(): void;
  endStmt(): void;
  parseExpr(): Expr;
  parsePropsBlock(): PropMap;
  parseBraceBlock(): Stmt[];
  parseStmt(): Stmt | null;
  parseNumber(): number;
  parseLiteralValue(): number | boolean | string;
  unexpectedIn(where: string, holds: string): never;
  parseStrList(): string[];
  parseId(): Expr;
  eatStr(): string;
  parseFile(): Stmt[];
  parseBareExpr(): Expr;
}
