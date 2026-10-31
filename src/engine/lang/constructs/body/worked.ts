import type { WorkedStep, WorkedStmt } from '../../ast';
import { CompileError } from '../../errors';
import { lowerNew } from '@/engine/worked';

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
