import type { Expr, WrongAnswer, ExerciseCommon } from '../../ast';
import { CompileError } from '../../errors';
import type { ParserCtx } from '../../parse/ctx';
import { parseWorked } from '../body/worked';
import { parseOr } from '../../parse/expr';

// ask / hint / skill / ! lines are shared by every exercise kind. returns
// true if it consumed a common line, false if the caller should handle it.
export function parseCommonLine(p: ParserCtx, common: ExerciseCommon): boolean {
  if (p.at('ask')) {
    p.pos++;
    common.ask = p.eatStr();
    p.endStmt();
    return true;
  }
  if (p.at('hint')) {
    p.pos++;
    common.hints.push(p.eatStr());
    p.endStmt();
    return true;
  }
  if (p.at('skill')) {
    p.pos++;
    p.eat('COLON');
    common.skill = p.eatStr();
    p.endStmt();
    return true;
  }
  if (p.at('expect')) {
    const ln = p.peek().line;
    p.pos++;
    p.eat('COLON');
    common.expect = { expr: p.parseExpr(), ln };
    p.endStmt();
    return true;
  }
  if (p.at('reading')) {
    const ln = p.peek().line;
    p.pos++;
    p.eat('COLON');
    const expr = p.parseExpr();
    let at: Expr | undefined;
    if (p.at('at')) {
      p.pos++;
      at = p.parseExpr();
      if (at.k !== 'dict') throw new CompileError('reading: at takes a { name: value } block', ln);
    }
    common.reading = { expr, at, ln };
    p.endStmt();
    return true;
  }
  if (p.at('showme') || p.at('dur')) {
    const key = p.peek().raw as 'showme' | 'dur';
    const ln = p.peek().line;
    p.pos++;
    p.eat('COLON');
    common[key] = { expr: p.parseExpr(), ln };
    p.endStmt();
    return true;
  }
  if (p.at('after')) {
    const ln = p.peek().line;
    p.pos++;
    p.eat('COLON');
    if (p.at('goals')) {
      p.pos++;
      common.after = { on: 'goals', ln };
    } else if (p.check('NUM')) {
      common.after = { on: Number(p.peek().raw), ln };
      p.pos++;
    } else {
      const t = p.peek();
      throw new CompileError('after: takes goals or a timeline step number', t.line, t.col);
    }
    p.endStmt();
    return true;
  }
  if (p.at('onwrong')) {
    p.pos++;
    p.eat('COLON');
    const target = p.eatStr();
    let retry = false;
    if (p.at('retry')) {
      p.pos++;
      retry = true;
    }
    common.onwrong = { slide: target, retry };
    p.endStmt();
    return true;
  }
  if (p.at('worked')) {
    const t = p.peek();
    if (common.stuck)
      throw new CompileError('this exercise already has its worked ladder', t.line, t.col);
    common.stuck = parseWorked(p, t.line);
    return true;
  }
  if (p.check('BANG')) {
    p.pos++;
    common.explanation = p.eatStr();
    p.endStmt();
    return true;
  }
  return false;
}

export function parseWrong(p: ParserCtx): WrongAnswer {
  const wln = p.peek().line;
  p.pos++;
  let entry: WrongAnswer;
  if (p.at('expr') && p.tokens[p.pos + 1]?.type === 'STR') {
    p.pos++;
    entry = { expr: p.eatStr(), ln: wln };
  } else entry = { value: parseOr(p), ln: wln };
  if (p.check('STR')) entry.why = p.eatStr();
  if (p.check('ARROW')) {
    p.pos++;
    const slide = p.eatStr();
    let retry = false;
    if (p.at('retry')) {
      p.pos++;
      retry = true;
    }
    entry.onwrong = { slide, retry };
  }
  if (!entry.why && !entry.onwrong)
    throw new CompileError('wrong <value> needs a "why" or a -> "detour-id"', wln);
  return entry;
}
