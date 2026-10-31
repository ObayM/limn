import type { Stmt, Expr, QuizOption, Branch, ExerciseCommon } from '../../ast';
import { CompileError } from '../../errors';
import { cNum, branchIR } from '../../emit/helpers';
import type { ParserCtx } from '../../parse/ctx';
import { parseCommonLine } from './common';

export function emitQuiz(s: Extract<Stmt, { k: 'quiz' }>) {
  if (!s.common.ask) throw new CompileError('quiz needs an ask "..."', s.ln);
  const correct = s.options.findIndex((o) => o.correct);
  if (correct < 0) throw new CompileError('quiz needs a * correct option', s.ln);
  const starCount = s.options.filter((o) => o.correct).length;
  if (starCount > 1) {
    throw new CompileError(
      `quiz has ${starCount} options marked *, but a quiz takes exactly one correct answer`,
      s.ln
    );
  }
  const seen = new Set<string>();
  for (const o of s.options) {
    if (seen.has(o.text)) {
      throw new CompileError(
        `quiz lists "${o.text}" twice, so the learner can't tell them apart`,
        s.ln
      );
    }
    seen.add(o.text);
  }
  return {
    kind: 'quiz' as const,
    prompt: s.common.ask,
    options: s.options.map((o) => {
      if (o.correct && o.onwrong)
        throw new CompileError(`the correct option "${o.text}" can't have an onwrong:`, s.ln);
      return {
        text: o.text,
        ...(o.why && { why: o.why }),
        ...(o.onwrong && { onwrong: branchIR(o.onwrong) }),
        ...(o.value && { value: cNum(o.value, {}, s.ln) }),
      };
    }),
    correct,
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

export function parseQuiz(p: ParserCtx, ln: number): Stmt {
  p.eat('IDENT', 'quiz');
  p.eat('LC');
  p.skipNL();
  const options: QuizOption[] = [];
  const common: ExerciseCommon = { ask: '', hints: [] };
  while (!p.check('RC') && !p.check('EOF')) {
    if (parseCommonLine(p, common)) continue;
    if (p.check('MINUS') || p.check('STAR')) {
      const correct = p.check('STAR');
      p.pos++;
      const text = p.eatStr();
      let why: string | undefined;
      let onwrong: Branch | undefined;
      let value: Expr | undefined;
      if (p.check('LC')) {
        const optLine = p.peek().line;
        const props = p.parsePropsBlock();
        const v = props.get('value');
        if (v !== undefined) {
          if (v === true) throw new CompileError('value: on an option needs a number', optLine);
          value = v;
        }
        const w = props.get('why');
        if (w && w !== true && w.k === 'str') why = w.v;
        const o = props.get('onwrong');
        if (o !== undefined) {
          if (o === true || o.k !== 'str')
            throw new CompileError('onwrong: on an option needs a slide id string', optLine);
          onwrong = { slide: o.v, retry: props.get('retry') === true };
        } else if (props.has('retry')) {
          throw new CompileError('retry only means something next to onwrong:', optLine);
        }
      }
      options.push({ text, correct, why, ...(onwrong && { onwrong }), ...(value && { value }) });
      p.endStmt();
    } else {
      const t = p.peek();
      const what = t.type === 'IDENT' ? `"${t.raw}"` : t.type;
      throw new CompileError(`unexpected ${what} in quiz — use ask/-/*/!/hint`, t.line, t.col);
    }
  }
  p.eat('RC');
  return { k: 'quiz', options, common, ln };
}
