import type { Token } from './tokens';
import type { Stmt } from './ast';
import { CompileError } from './errors';
import type { ParserCtx } from './parse/ctx';
import { makeParser } from './parse/core';
import { PARSERS } from './constructs';
import { parseCallStmt } from './constructs/logic/call';
import { parseLesson } from './constructs/lesson/lesson';
import { parseVideo } from './constructs/video/video';
import { isSceneType, parseScene } from './constructs/body/scene';

export { parseExprTokens } from './parse/core';

function parseStmt(p: ParserCtx): Stmt | null {
  p.skipNL();
  const tok = p.tokens[p.pos];
  if (tok.type === 'EOF' || tok.type === 'RC') return null;
  if (tok.type === 'NUM')
    throw new CompileError(
      'a line here starts with a word, not a number. Measured data goes in a plot: plot rate = [(10, 12), (20, 30)]',
      tok.line,
      tok.col
    );
  if (tok.type !== 'IDENT') {
    throw new CompileError(`expected statement, got ${tok.type}`, tok.line, tok.col);
  }
  return (PARSERS.get(tok.raw) ?? parseCallStmt)(p, tok.line);
}

function parseFile(p: ParserCtx): Stmt[] {
  p.skipNL();
  if (p.at('lesson')) {
    const lesson = parseLesson(p, p.peek().line);
    p.skipNL();
    if (!p.check('EOF')) {
      const t = p.peek();
      throw new CompileError('unexpected content after the lesson block', t.line, t.col);
    }
    return [lesson];
  }
  if (p.at('video')) {
    const video = parseVideo(p, p.peek().line);
    p.skipNL();
    if (!p.check('EOF')) {
      const t = p.peek();
      throw new CompileError('unexpected content after the video block', t.line, t.col);
    }
    return [video];
  }
  if (!p.at('scene')) {
    const t = p.peek();
    if (isSceneType(t.raw))
      throw new CompileError(
        `a scene starts with the word scene: write scene ${t.raw} { ... }`,
        t.line,
        t.col
      );
    throw new CompileError(
      'a Limn file must start with a "scene <type> { ... }", "lesson", or "video" block',
      t.line,
      t.col
    );
  }
  const scene = parseScene(p, p.peek().line);
  p.skipNL();
  if (!p.check('EOF')) {
    const t = p.peek();
    throw new CompileError(
      "this comes after the scene's closing }. Everything in a scene goes inside its braces, one statement per line",
      t.line,
      t.col
    );
  }
  return [scene];
}

export function parse(tokens: Token[]): Stmt[] {
  return parseFile(makeParser(tokens, parseStmt));
}
