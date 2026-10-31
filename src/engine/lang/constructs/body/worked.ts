import type { WorkedStep, WorkedStmt } from '../../ast';
import { CompileError } from '../../errors';
import { lowerNew } from '@/engine/worked';
import type { ParserCtx } from '../../parse/ctx';

export function emitStuck(
  w: WorkedStmt,
  exercise: { kind: string },
  tint: (text: string) => string
): { steps: ReturnType<typeof emitWorkedStep>[]; text?: string } {
  if (w.title !== null)
    throw new CompileError(
      "a worked ladder opens from the I'm stuck button, so it takes no title",
      w.ln
    );
  if (w.steps.length < 3)
    throw new CompileError(
      'a worked ladder needs at least 3 steps: what the question asks, the working, then the answer',
      w.ln
    );
  if (w.steps.length > 6)
    throw new CompileError(
      'a worked ladder has at most 6 steps; fold the finer ones into a detail { } under a step',
      w.ln
    );
  if ('vary' in exercise)
    throw new CompileError(
      'a worked ladder has fixed numbers, so it would be wrong for a numeric that varies; take out vary or the ladder',
      w.ln
    );
  const stuck = {
    steps: w.steps.map((st) => emitWorkedStep(st, tint)),
    ...(w.text.trim() && { text: tint(w.text) }),
  };
  if (JSON.stringify(stuck).includes('${'))
    throw new CompileError(
      'a worked ladder is fixed text, so it cannot fill in ${...}; write the value out',
      w.ln
    );
  return stuck;
}

export function emitWorkedStep(
  st: WorkedStep,
  tint: (text: string) => string
): { tex: string; why?: string; detail?: { tex: string; why?: string }[] } {
  if (!st.tex.trim())
    throw new CompileError('this step has no math; step "..." holds the line itself', st.ln);
  if (st.tex.includes('$'))
    throw new CompileError(
      'a step is the math itself, so leave out the $ around it, like step "2x = 8"',
      st.ln
    );
  const tex = lowerNew(st.tex);
  if (tex === null)
    throw new CompileError('\\new needs braces around what changed, like \\new{6x}', st.ln);
  if (st.why !== null && !st.why.trim())
    throw new CompileError('why: is empty; say why this step follows, or leave it off', st.ln);
  if (st.detail?.length === 0)
    throw new CompileError('detail needs at least one step inside it', st.ln);
  return {
    tex,
    ...(st.why !== null && { why: tint(st.why) }),
    ...(st.detail && { detail: st.detail.map((d) => emitWorkedStep(d, tint)) }),
  };
}

export function parseWorked(p: ParserCtx, ln: number): WorkedStmt {
  p.eat('IDENT', 'worked');
  const title = p.check('STR') ? p.eatStr() : null;
  p.eat('LC');
  p.skipNL();
  const steps: WorkedStep[] = [];
  const parts: string[] = [];
  while (!p.check('RC') && !p.check('EOF')) {
    if (p.check('PROSE')) {
      parts.push(p.peek().raw);
      p.pos++;
      p.skipNL();
    } else if (p.at('step')) {
      if (parts.length)
        throw new CompileError(
          'the > lines close the solution, so they go after the last step',
          p.peek().line,
          p.peek().col
        );
      steps.push(parseWorkedStep(p, true));
    } else p.unexpectedIn('worked', 'step lines, then optional > lines');
  }
  p.eat('RC');
  p.skipNL();
  return { k: 'worked', title, steps, text: parts.join('\n'), ln };
}

export function parseWorkedStep(p: ParserCtx, canNest: boolean): WorkedStep {
  const ln = p.peek().line;
  p.eat('IDENT', 'step');
  const tex = p.eatStr();
  let why: string | null = null;
  let detail: WorkedStep[] | null = null;
  if (p.check('LC')) {
    p.pos++;
    p.skipNL();
    while (!p.check('RC') && !p.check('EOF')) {
      const t = p.peek();
      if (p.at('why')) {
        if (why !== null) throw new CompileError('this step already has a why:', t.line, t.col);
        p.pos++;
        p.eat('COLON');
        why = p.eatStr();
      } else if (p.at('detail')) {
        if (!canNest)
          throw new CompileError(
            'a step inside detail cannot have its own detail, keep it to one level',
            t.line,
            t.col
          );
        if (detail) throw new CompileError('this step already has a detail', t.line, t.col);
        p.pos++;
        p.eat('LC');
        p.skipNL();
        detail = [];
        while (!p.check('RC') && !p.check('EOF')) {
          if (!p.at('step')) p.unexpectedIn('detail', 'step lines');
          detail.push(parseWorkedStep(p, false));
        }
        p.eat('RC');
      } else p.unexpectedIn('step', 'why: and an optional detail { ... }');
      if (p.check('COMMA')) p.pos++;
      p.skipNL();
    }
    p.eat('RC');
  }
  p.endStmt();
  return { tex, why, detail, ln };
}
