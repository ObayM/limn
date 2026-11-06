import type { Expr, Stmt, WrongAnswer, ExerciseCommon } from '../../ast';
import { evalExpr, ExprError, BUILTINS, CONSTS } from '@/engine/expr';
import type { ExprIR, Value } from '@/engine/expr';
import { CompileError } from '../../errors';
import { withinTolerance } from '@/engine/checks/number';
import { parseTypedExpr, exprNames } from '@/engine/checks/expression';
import { variantScope } from '@/engine/runtime/variant';
import { cNum, lowerTree, asIR, foldIR, branchIR, treeAt } from '../../emit/helpers';
import type { ParserCtx } from '../../parse/ctx';
import { parseCommonLine, parseWrong } from './common';

export const MAX_VARIANTS = 2000;

function varyValues(v: { name: string; values: Expr; ln: number }): number[] {
  const e = v.values;
  if (e.k === 'list') return e.items.map((it) => cNum(it, {}, v.ln));
  if (e.k === 'call' && e.fn === 'range' && (e.args.length === 2 || e.args.length === 3)) {
    const [lo, hi, step] = e.args.map((a) => cNum(a, {}, v.ln));
    const by = step ?? 1;
    if (!(by > 0)) throw new CompileError(`vary ${v.name}: the step must be positive`, v.ln);
    const out: number[] = [];
    for (let x = lo; x < hi - 1e-9 && out.length <= MAX_VARIANTS; x += by)
      out.push(Number(x.toFixed(9)));
    return out;
  }
  throw new CompileError(`vary ${v.name} in range(start, end) or in [a, b, c]`, v.ln);
}

// `tolerance: 0.05` is a distance, `tolerance: 2%` a share of the answer, which
// is the only kind that fits an answer like 2.5e20 or one that varies in size.
// the percent form carries no distance at all
function numericTolerance(s: Extract<Stmt, { k: 'numeric' }>) {
  if (s.relTolerance !== null) {
    if (!(s.relTolerance > 0 && s.relTolerance < 1))
      throw new CompileError('a tolerance in percent is above 0% and under 100%', s.ln);
    return { tolerance: 0, relTolerance: s.relTolerance };
  }
  const tolerance = s.tolerance ? cNum(s.tolerance, {}, s.ln) : 1e-6;
  if (tolerance < 0) throw new CompileError('tolerance must not be negative', s.ln);
  return { tolerance };
}

function wrongForm(w: { expr: string; ln: number }, taken = new Set<string>()): ExprIR {
  const e = parseTypedExpr(w.expr);
  if (!e)
    throw new CompileError(
      `wrong expr "${w.expr}" doesn't read as an expression; write it the way a student types it, like "6 + h"`,
      w.ln
    );
  const names = [...exprNames(e)];
  if (!names.length)
    throw new CompileError(
      `wrong expr "${w.expr}" has no letter in it, so write it as a plain wrong <value>`,
      w.ln
    );
  const clash = names.find((n) => taken.has(n));
  if (clash)
    throw new CompileError(
      `wrong expr "${w.expr}" uses ${clash}, which is a vary name, and the student only ever sees its number`,
      w.ln
    );
  return e;
}

function emitVaryingNumeric(s: Extract<Stmt, { k: 'numeric' }>) {
  const names = new Set<string>();
  const vary = s.vary.map((v) => {
    if (names.has(v.name)) throw new CompileError(`vary ${v.name} is declared twice`, v.ln);
    if (v.name in CONSTS || v.name in BUILTINS)
      throw new CompileError(`vary ${v.name}: that name is taken`, v.ln);
    names.add(v.name);
    const values = varyValues(v);
    if (!values.length) throw new CompileError(`vary ${v.name} has no values`, v.ln);
    return { name: v.name, values };
  });
  const total = vary.reduce((n, v) => n * v.values.length, 1);
  if (total > MAX_VARIANTS)
    throw new CompileError(
      `${total} combinations of vary is too many (at most ${MAX_VARIANTS})`,
      s.ln
    );

  const tol = numericTolerance(s);
  const near = (a: number, b: number) => withinTolerance(a, b, tol);
  const answerExprs = s.answers.map((a) => asIR(foldIR(lowerTree(a, {}))));
  const wrongExprs = s.wrong.map((w) =>
    'expr' in w ? wrongForm(w, names) : asIR(foldIR(lowerTree(w.value, {})))
  );
  const expectExpr =
    s.common.expect && asIR(foldIR(treeAt(s.common.expect.expr, s.common.expect.ln)));

  const at = (e: ExprIR, scope: Record<string, number>, ln: number, what: string) => {
    let v: Value;
    try {
      v = evalExpr(e, scope);
    } catch (err) {
      if (err instanceof ExprError) throw new CompileError(`${what}: ${err.message}`, ln);
      throw err;
    }
    if (typeof v !== 'number' || !Number.isFinite(v)) {
      const where = Object.entries(scope)
        .map(([k, n]) => `${k} = ${n}`)
        .join(', ');
      throw new CompileError(`${what} is not a number when ${where}`, ln);
    }
    return v;
  };

  let first: number[] = [];
  for (let i = 0; i < total; i++) {
    const scope = variantScope(vary, i);
    const where = Object.entries(scope)
      .map(([k, n]) => `${k} = ${n}`)
      .join(', ');
    const answers = answerExprs.map((e) => at(e, scope, s.ln, 'answer'));
    if (i === 0) first = answers;
    if (expectExpr) {
      const expected = at(expectExpr, scope, s.common.expect!.ln, 'expect:');
      if (!answers.some((a) => near(a, expected)))
        throw new CompileError(
          `expect: works out to ${expected} when ${where}, but the answer is ${answers.join(' or ')}`,
          s.common.expect!.ln
        );
    }
    const seen: number[] = [];
    s.wrong.forEach((w, j) => {
      if ('expr' in w) return;
      const value = at(wrongExprs[j], scope, w.ln, 'wrong');
      if (answers.some((a) => near(a, value)))
        throw new CompileError(`wrong ${value} is also a right answer when ${where}`, w.ln);
      if (seen.some((v) => near(v, value)))
        throw new CompileError(`two wrong lines both mean ${value} when ${where}`, w.ln);
      seen.push(value);
    });
  }

  return {
    kind: 'numeric' as const,
    prompt: s.common.ask,
    answers: first,
    answerExprs,
    vary,
    ...tol,
    ...(s.wrong.length && {
      wrong: s.wrong.map((w, j) => ({
        ...('expr' in w
          ? { expr: wrongExprs[j] }
          : {
              value: at(wrongExprs[j], variantScope(vary, 0), w.ln, 'wrong'),
              valueExpr: wrongExprs[j],
            }),
        ...(w.why && { why: w.why }),
        ...(w.onwrong && { onwrong: branchIR(w.onwrong) }),
      })),
    }),
    ...(s.unit && { unit: s.unit }),
    hints: s.common.hints,
    ...(s.common.explanation && { explanation: s.common.explanation }),
    ...(s.common.skill && { skill: s.common.skill }),
    ...(s.common.onwrong && { onwrong: branchIR(s.common.onwrong) }),
  };
}

export function emitNumeric(s: Extract<Stmt, { k: 'numeric' }>) {
  if (!s.common.ask) throw new CompileError('numeric needs an ask "..."', s.ln);
  if (!s.answers.length) throw new CompileError('numeric needs an answer: <number>', s.ln);
  if (s.vary.length) return emitVaryingNumeric(s);
  // answers/tolerance fold to constants at compile time (e.g. 64/3, sqrt(2))
  const answers = s.answers.map((a) => cNum(a, {}, s.ln));
  const tol = numericTolerance(s);

  if (s.common.expect) {
    const { expr, ln } = s.common.expect;
    const expected = cNum(expr, {}, ln);
    if (!Number.isFinite(expected)) {
      throw new CompileError(`expect: worked out to ${expected}, which can't be an answer`, ln);
    }
    if (!answers.some((a) => withinTolerance(expected, a, tol))) {
      throw new CompileError(
        `expect: works out to ${expected}, but the answer is ${answers.join(' or ')}, so one of them is wrong`,
        ln
      );
    }
  }
  const wrong = s.wrong.map((w) => {
    const note = {
      ...(w.why && { why: w.why }),
      ...(w.onwrong && { onwrong: branchIR(w.onwrong) }),
    };
    if ('expr' in w) return { expr: wrongForm(w), ...note };
    const value = cNum(w.value, {}, w.ln);
    if (answers.some((a) => withinTolerance(value, a, tol)))
      throw new CompileError(`wrong ${value} is also a right answer`, w.ln);
    return { value, ...note };
  });
  return {
    kind: 'numeric' as const,
    prompt: s.common.ask,
    answers,
    ...tol,
    ...(wrong.length && { wrong }),
    ...(s.unit && { unit: s.unit }),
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

export function parseNumeric(p: ParserCtx, ln: number): Stmt {
  p.eat('IDENT', 'numeric');
  p.eat('LC');
  p.skipNL();
  const answers: Expr[] = [];
  let tolerance: Expr | null = null;
  let relTolerance: number | null = null;
  let unit: string | null = null;
  const wrong: WrongAnswer[] = [];
  const vary: { name: string; values: Expr; ln: number }[] = [];
  const common: ExerciseCommon = { ask: '', hints: [] };
  while (!p.check('RC') && !p.check('EOF')) {
    if (parseCommonLine(p, common)) continue;
    if (p.at('vary')) {
      const vln = p.peek().line;
      p.pos++;
      const name = p.eatIdent();
      p.eat('IDENT', 'in');
      vary.push({ name, values: p.parseExpr(), ln: vln });
      p.endStmt();
    } else if (p.at('wrong')) {
      wrong.push(parseWrong(p));
      p.endStmt();
    } else if (p.at('answer')) {
      p.pos++;
      p.eat('COLON');
      answers.push(p.parseExpr()); // any listed value is accepted
      p.endStmt();
    } else if (p.at('tolerance')) {
      p.pos++;
      p.eat('COLON');
      const after = p.tokens[p.pos + 2]?.type;
      if (
        p.check('NUM') &&
        p.tokens[p.pos + 1].type === 'PCT' &&
        (after === 'NL' || after === 'RC')
      ) {
        relTolerance = Number(p.eat('NUM').raw) / 100;
        p.pos++;
      } else tolerance = p.parseExpr();
      p.endStmt();
    } else if (p.at('unit')) {
      p.pos++;
      p.eat('COLON');
      unit = p.eatStr();
      p.endStmt();
    } else {
      const t = p.peek();
      const what = t.type === 'IDENT' ? `"${t.raw}"` : t.type;
      throw new CompileError(
        `unexpected ${what} in numeric - use ask/answer/vary/wrong/tolerance/unit/hint/!`,
        t.line,
        t.col
      );
    }
  }
  p.eat('RC');
  return { k: 'numeric', answers, tolerance, relTolerance, unit, wrong, vary, common, ln };
}
