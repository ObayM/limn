import type { Stmt, ExerciseCommon, WrongAnswer } from '../../ast';
import { CompileError } from '../../errors';
import { branchIR } from '../../emit/helpers';
import type { ParserCtx } from '../../parse/ctx';
import { parseCommonLine, parseWrong } from './common';
import { SmilesError } from '@/engine/chem/draw';
import { LayoutError, layout2d } from '@/engine/chem/layout2d';
import { nameOf } from '@/engine/chem/naming';
import { normalizeName } from '@/engine/chem/normalize';

const VIEWS = ['full', 'condensed', 'skeletal'] as const;
const LANGS = ['en', 'ar'] as const;

export function emitName(s: Extract<Stmt, { k: 'name' }>) {
  if (!s.common.ask) throw new CompileError('name needs an ask "..."', s.ln);
  if (!s.molecule) throw new CompileError('name needs molecule: "<SMILES>"', s.ln);

  const view = (s.view ?? 'condensed') as (typeof VIEWS)[number];
  if (!VIEWS.includes(view))
    throw new CompileError('name view: takes full | condensed | skeletal', s.ln);
  const lang = (s.lang ?? (/[؀-ۿ]/.test(s.common.ask) ? 'ar' : 'en')) as 'en' | 'ar';
  if (!LANGS.includes(lang)) throw new CompileError('name lang: takes en | ar', s.ln);

  let made: string | null;
  try {
    layout2d(s.molecule, view);
    made = nameOf(s.molecule, lang);
  } catch (e) {
    if (e instanceof SmilesError)
      throw new CompileError(
        `name molecule "${s.molecule}": ${e.message} (SMILES column ${e.column + 1})`,
        s.ln,
        s.smilesCol - 1 + e.column
      );
    if (e instanceof LayoutError)
      throw new CompileError(`name molecule "${s.molecule}": ${e.message}`, s.ln, s.smilesCol - 1);
    throw e;
  }

  if (made === null && !s.answer)
    throw new CompileError(
      `name can't work out a name for "${s.molecule}" in ${lang === 'ar' ? 'Arabic' : 'English'}, so write it as answer: "..."`,
      s.ln
    );
  if (made !== null && s.answer && normalizeName(s.answer) !== normalizeName(made))
    throw new CompileError(
      `answer: "${s.answer}" disagrees with the name worked out for "${s.molecule}", which is "${made}"; drop the answer: line, or put an alternative name in accept:`,
      s.ln
    );

  const answers: string[] = [];
  for (const a of [made ?? s.answer!, ...s.accept]) {
    if (!normalizeName(a)) throw new CompileError('an accepted name must not be empty', s.ln);
    if (!answers.some((x) => normalizeName(x) === normalizeName(a))) answers.push(a);
  }

  const taken = new Set<string>();
  const wrong = s.wrong.map((w) => {
    if (!('value' in w) || w.value.k !== 'str')
      throw new CompileError(
        'wrong in name takes a quoted name, like wrong "3-methylpentane"',
        w.ln
      );
    const name = w.value.v;
    const key = normalizeName(name);
    if (answers.some((a) => normalizeName(a) === key))
      throw new CompileError(`wrong "${name}" is also a right answer`, w.ln);
    if (taken.has(key)) throw new CompileError(`two wrong lines both mean "${name}"`, w.ln);
    taken.add(key);
    return {
      name,
      ...(w.why && { why: w.why }),
      ...(w.onwrong && { onwrong: branchIR(w.onwrong) }),
    };
  });

  return {
    kind: 'name' as const,
    prompt: s.common.ask,
    molecule: s.molecule,
    view,
    lang,
    answers,
    ...(wrong.length && { wrong }),
    hints: s.common.hints,
    ...(s.common.explanation && { explanation: s.common.explanation }),
    ...(s.common.skill && { skill: s.common.skill }),
    ...(s.common.onwrong && { onwrong: branchIR(s.common.onwrong) }),
  };
}

export function parseName(p: ParserCtx, ln: number): Stmt {
  p.eat('IDENT', 'name');
  p.eat('LC');
  p.skipNL();
  let molecule = '';
  let smilesCol = 1;
  let view: string | null = null;
  let lang: string | null = null;
  let answer: string | null = null;
  const accept: string[] = [];
  const wrong: WrongAnswer[] = [];
  const common: ExerciseCommon = { ask: '', hints: [] };
  while (!p.check('RC') && !p.check('EOF')) {
    if (parseCommonLine(p, common)) continue;
    if (p.at('molecule')) {
      p.pos++;
      p.eat('COLON');
      smilesCol = p.peek().col;
      molecule = p.eatStr();
      p.endStmt();
    } else if (p.at('view')) {
      p.pos++;
      p.eat('COLON');
      view = p.eatIdent();
      p.endStmt();
    } else if (p.at('lang')) {
      p.pos++;
      p.eat('COLON');
      lang = p.eatIdent();
      p.endStmt();
    } else if (p.at('answer')) {
      p.pos++;
      p.eat('COLON');
      answer = p.eatStr();
      p.endStmt();
    } else if (p.at('accept')) {
      p.pos++;
      p.eat('COLON');
      if (p.check('LB')) accept.push(...p.parseStrList());
      else accept.push(p.eatStr());
      p.endStmt();
    } else if (p.at('wrong')) {
      wrong.push(parseWrong(p));
      p.endStmt();
    } else {
      const t = p.peek();
      const what = t.type === 'IDENT' ? `"${t.raw}"` : t.type;
      throw new CompileError(
        `unexpected ${what} in name - use ask/molecule/view/lang/answer/accept/wrong/hint/!`,
        t.line,
        t.col
      );
    }
  }
  p.eat('RC');
  return { k: 'name', molecule, smilesCol, view, lang, answer, accept, wrong, common, ln };
}
