import type { Expr, Stmt, ExerciseCommon } from '../../ast';
import { evalExpr, ExprError } from '@/engine/expr';
import type { ExprIR, Value } from '@/engine/expr';
import { CompileError } from '../../errors';
import { cNum, lowerTree, asIR, foldIR } from '../../emit/helpers';
import type { ParserCtx } from '../../parse/ctx';
import { parseCommonLine } from './common';

function tuplePair(e: Expr, ln: number, what: string): [number, number] {
  if (e.k !== 'tuple' || e.items.length < 2) throw new CompileError(`${what} needs a (x, y)`, ln);
  return [cNum(e.items[0], {}, ln), cNum(e.items[1], {}, ln)];
}

function emitFollows(
  expr: Expr,
  overExpr: Expr | null,
  targets: [number, number][],
  ln: number
): { expr: ExprIR; over: [number, number] } {
  let over: [number, number];
  if (overExpr) {
    if (overExpr.k !== 'list' || overExpr.items.length !== 2)
      throw new CompileError('over: needs [start, end]', ln);
    over = [cNum(overExpr.items[0], {}, ln), cNum(overExpr.items[1], {}, ln)];
  } else if (targets.length >= 2) {
    const xs = targets.map((t) => t[0]);
    over = [Math.min(...xs), Math.max(...xs)];
  } else {
    throw new CompileError('follows: needs an over: [start, end] to check it on', ln);
  }
  if (!(over[1] > over[0])) throw new CompileError('over: end must be bigger than start', ln);

  const tree = asIR(foldIR(lowerTree(expr, {})));
  let finite = 0;
  for (let i = 0; i <= 20; i++) {
    const x = over[0] + ((over[1] - over[0]) * i) / 20;
    let y: Value;
    try {
      y = evalExpr(tree, { x });
    } catch (e) {
      if (e instanceof ExprError) throw new CompileError(`follows: ${e.message}`, ln);
      throw e;
    }
    if (typeof y !== 'number') throw new CompileError('follows: must be a number in x', ln);
    if (Number.isFinite(y)) finite++;
  }
  if (finite < 18) throw new CompileError('follows: is undefined over most of over:', ln);
  return { expr: tree, over };
}

export function emitSketch(s: Extract<Stmt, { k: 'sketch' }>) {
  if (!s.common.ask) throw new CompileError('sketch needs an ask "..."', s.ln);
  if (s.overlay && s.mode !== 'curve')
    throw new CompileError('overlay only works on sketch curve', s.ln);
  if (s.overlay && !s.follows)
    throw new CompileError('overlay needs a follows: so it knows which curve to draw', s.ln);

  if (s.mode === 'line') {
    if (!s.through) throw new CompileError('sketch line needs a through (x, y) point', s.ln);
    if (!s.slope) throw new CompileError('sketch line needs a slope: <n>', s.ln);
    const through = tuplePair(s.through, s.ln, 'through');
    const slope = cNum(s.slope, {}, s.ln);
    const tol = s.tol ? cNum(s.tol, {}, s.ln) : 0.4;
    const slopeTol = s.slopeTol ? cNum(s.slopeTol, {}, s.ln) : 0.5;
    if (tol < 0 || slopeTol < 0) throw new CompileError('tolerance must not be negative', s.ln);
    return {
      kind: 'sketch' as const,
      mode: 'line' as const,
      prompt: s.common.ask,
      through,
      slope,
      tol,
      slopeTol,
      hints: s.common.hints,
      ...(s.common.explanation && { explanation: s.common.explanation }),
      ...(s.common.skill && { skill: s.common.skill }),
      ...(s.common.onwrong && {
        onwrong: {
          slide: s.common.onwrong.slide,
          ...(s.common.onwrong.retry && { retry: true }),
        },
      }),
    };
  }

  if ((s.follows || s.over) && s.mode !== 'curve')
    throw new CompileError('follows: and over: only work on sketch curve', s.ln);
  if (!s.near.length && !s.follows) {
    throw new CompileError(`sketch ${s.mode} needs at least one near (x, y)`, s.ln);
  }
  const targets = s.near.map((t) => tuplePair(t, s.ln, 'near'));
  const tol = s.tol ? cNum(s.tol, {}, s.ln) : s.mode === 'curve' ? 0.5 : 0.4;
  if (tol < 0) throw new CompileError('tolerance must not be negative', s.ln);
  const follows = s.follows ? emitFollows(s.follows, s.over, targets, s.ln) : null;
  return {
    kind: 'sketch' as const,
    mode: s.mode,
    prompt: s.common.ask,
    targets,
    ...(follows && { follows: follows.expr, over: follows.over }),
    ...(s.overlay && { overlay: true }),
    tol,
    hints: s.common.hints,
    ...(s.common.explanation && { explanation: s.common.explanation }),
    ...(s.common.skill && { skill: s.common.skill }),
    ...(s.common.onwrong && {
      onwrong: {
        slide: s.common.onwrong.slide,
        ...(s.common.onwrong.retry && { retry: true }),
      },
    }),
  };
}

export function parseSketch(p: ParserCtx, ln: number): Stmt {
  p.eat('IDENT', 'sketch');
  if (!p.at('curve') && !p.at('points') && !p.at('line')) {
    const t = p.peek();
    throw new CompileError('sketch needs a mode — "curve", "points", or "line"', t.line, t.col);
  }
  const mode = p.eatIdent() as 'curve' | 'points' | 'line';
  p.eat('LC');
  p.skipNL();
  const near: Expr[] = [];
  let through: Expr | null = null;
  let slope: Expr | null = null;
  let tol: Expr | null = null;
  let slopeTol: Expr | null = null;
  let follows: Expr | null = null;
  let over: Expr | null = null;
  let overlay = false;
  const common: ExerciseCommon = { ask: '', hints: [] };
  while (!p.check('RC') && !p.check('EOF')) {
    if (parseCommonLine(p, common)) continue;
    if (p.at('overlay')) {
      p.pos++;
      overlay = true;
      p.endStmt();
    } else if (p.at('follows')) {
      p.pos++;
      p.eat('COLON');
      follows = p.parseExpr();
      p.endStmt();
    } else if (p.at('over')) {
      p.pos++;
      p.eat('COLON');
      over = p.parseExpr();
      p.endStmt();
    } else if (p.at('near')) {
      p.pos++;
      near.push(p.parseExpr());
      p.endStmt();
    } else if (p.at('through')) {
      p.pos++;
      through = p.parseExpr();
      p.endStmt();
    } else if (p.at('slope')) {
      p.pos++;
      p.eat('COLON');
      slope = p.parseExpr();
      p.endStmt();
    } else if (p.at('tol')) {
      p.pos++;
      p.eat('COLON');
      tol = p.parseExpr();
      p.endStmt();
    } else if (p.at('slopeTol')) {
      p.pos++;
      p.eat('COLON');
      slopeTol = p.parseExpr();
      p.endStmt();
    } else {
      const t = p.peek();
      const what = t.type === 'IDENT' ? `"${t.raw}"` : t.type;
      throw new CompileError(
        `unexpected ${what} in sketch - use ask/near/follows/over/overlay/through/slope/tol/hint/!`,
        t.line,
        t.col
      );
    }
  }
  p.eat('RC');
  return {
    k: 'sketch',
    mode,
    near,
    through,
    slope,
    tol,
    slopeTol,
    follows,
    over,
    overlay,
    common,
    ln,
  };
}
