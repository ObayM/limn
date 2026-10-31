import type { Stmt, ExerciseCommon } from '../../ast';
import { CompileError } from '../../errors';
import { splitTemplate, countSlots } from '../../template';
import type { TemplateSeg } from '../../template';
import { suggest } from '../../emit/helpers';
import type { ParserCtx } from '../../parse/ctx';
import { parseCommonLine } from './common';

export function emitBuild(s: Extract<Stmt, { k: 'build' }>) {
  if (!s.common.ask) throw new CompileError('build needs an ask "..."', s.ln);
  if (!s.bank.length) throw new CompileError('build needs a bank: [...]', s.ln);
  if (!s.answers.length) throw new CompileError('build needs an answer: [...]', s.ln);
  const bank = s.bank.map((label) => ({
    id: label,
    label,
    kind: /^[a-zA-Z0-9]/.test(label.replace(/\$/g, ''))
      ? ('operand' as const)
      : ('operator' as const),
  }));

  let template: TemplateSeg[] | null = null;
  let slots = s.slots ?? s.answers[0].length;
  if (s.template !== null) {
    template = splitTemplate(s.template, s.ln);
    const templateSlots = countSlots(template);
    if (templateSlots === 0) {
      throw new CompileError(
        'template has no slots — mark each blank with ___ (three or more underscores) outside any $...$ span',
        s.ln
      );
    }
    if (s.slots !== null && s.slots !== templateSlots) {
      throw new CompileError(
        `slots: ${s.slots} disagrees with the template, which has ${templateSlots} — drop slots: and let the template decide`,
        s.ln
      );
    }
    slots = templateSlots;
  }

  const misses = s.misses.map((m) => {
    if (!s.bank.includes(m.token))
      throw new CompileError(
        `miss "${m.token}": that token isn't in the bank${suggest(m.token, s.bank)}`,
        m.ln
      );
    if (s.answers.some((a) => a.includes(m.token)))
      throw new CompileError(
        `miss "${m.token}": that token is part of an accepted answer, so placing it isn't a mistake`,
        m.ln
      );
    return { token: m.token, why: m.why };
  });

  return {
    kind: 'build' as const,
    prompt: s.common.ask,
    bank,
    answers: s.answers,
    slots,
    ...(template && { template }),
    ...(s.reusable && { reusable: true }),
    ...(misses.length && { misses }),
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

export function parseBuild(p: ParserCtx, ln: number): Stmt {
  p.eat('IDENT', 'build');
  p.eat('LC');
  p.skipNL();
  const bank: string[] = [];
  const answers: string[][] = [];
  let slots: number | null = null;
  let template: string | null = null;
  let reusable = false;
  const misses: { token: string; why: string; ln: number }[] = [];
  const common: ExerciseCommon = { ask: '', hints: [] };
  while (!p.check('RC') && !p.check('EOF')) {
    if (parseCommonLine(p, common)) continue;
    if (p.at('miss')) {
      const line = p.peek().line;
      p.pos++;
      const token = p.eatStr();
      misses.push({ token, why: p.eatStr(), ln: line });
      p.endStmt();
    } else if (p.at('bank')) {
      p.pos++;
      p.eat('COLON');
      bank.push(...p.parseStrList());
      p.endStmt();
    } else if (p.at('answer')) {
      p.pos++;
      p.eat('COLON');
      answers.push(p.parseStrList());
      p.endStmt();
    } else if (p.at('slots')) {
      p.pos++;
      p.eat('COLON');
      slots = parseFloat(p.eat('NUM').raw);
      p.endStmt();
    } else if (p.at('template')) {
      p.pos++;
      p.eat('COLON');
      template = p.eatStr();
      p.endStmt();
    } else if (p.at('reusable')) {
      p.pos++;
      reusable = true;
      p.endStmt();
    } else {
      const t = p.peek();
      const what = t.type === 'IDENT' ? `"${t.raw}"` : t.type;
      throw new CompileError(
        `unexpected ${what} in build — use ask/bank/answer/slots/template/reusable/miss/hint/!`,
        t.line,
        t.col
      );
    }
  }
  p.eat('RC');
  return { k: 'build', bank, answers, slots, template, reusable, misses, common, ln };
}
