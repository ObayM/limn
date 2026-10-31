import type { Stmt, ExerciseCommon, WrongAnswer } from '../../ast';
import { CompileError } from '../../errors';
import { branchIR } from '../../emit/helpers';
import type { ParserCtx } from '../../parse/ctx';
import { parseCommonLine, parseWrong } from './common';
import {
  configOf,
  defaultShow,
  diagram,
  OrbitalError,
  parsePattern,
  parseSpecies,
  shellOf,
} from '@/engine/chem/orbitals';

export function emitConfiguration(s: Extract<Stmt, { k: 'configuration' }>) {
  if (!s.common.ask) throw new CompileError('configuration needs an ask "..."', s.ln);
  if (!s.species)
    throw new CompileError('configuration needs species: "<symbol and charge>"', s.ln);

  let species;
  try {
    species = parseSpecies(s.species);
  } catch (e) {
    if (e instanceof OrbitalError)
      throw new CompileError(
        `configuration "${s.species}": ${e.message}`,
        s.ln,
        s.speciesCol - 1 + e.column
      );
    throw e;
  }

  let shells: string[];
  if (s.shells === null) shells = defaultShow(species, configOf(species));
  else {
    shells = s.shells.split(/\s+/).filter(Boolean);
    if (!shells.length)
      throw new CompileError('configuration shells: names at least one subshell', s.ln);
    for (const n of shells) {
      if (!shellOf(n))
        throw new CompileError(
          `configuration shells: "${n}" is not a subshell (1s, 2p, 3d ...)`,
          s.ln
        );
      if (shells.indexOf(n) !== shells.lastIndexOf(n))
        throw new CompileError(`configuration shells: ${n} is written twice`, s.ln);
    }
  }

  const d = diagram(species, shells, null, true);
  const names = d.shells.map((sh) => sh.shell.name);
  const answer = d.shells.map((sh) => sh.cells.join(''));

  const taken = new Set<string>();
  const wrong = s.wrong.map((w) => {
    if (!('value' in w) || w.value.k !== 'str')
      throw new CompileError(
        'wrong in configuration takes a quoted pattern, like wrong "4s:2 3d:22000" "why"',
        w.ln
      );
    let pattern;
    try {
      pattern = parsePattern(w.value.v);
    } catch (e) {
      if (e instanceof OrbitalError) throw new CompileError(e.message, w.ln);
      throw e;
    }
    for (const n of pattern.keys())
      if (!names.includes(n))
        throw new CompileError(
          `wrong: ${n} is not one of the drawn subshells (${names.join(' ')})`,
          w.ln
        );
    const cells = names.map((n, i) => pattern.get(n)?.join('') ?? answer[i]);
    const key = cells.join(' ');
    if (key === answer.join(' '))
      throw new CompileError(`wrong "${w.value.v}" is also the right answer`, w.ln);
    if (taken.has(key)) throw new CompileError(`two wrong lines both mean "${w.value.v}"`, w.ln);
    taken.add(key);
    return {
      cells,
      ...(w.why && { why: w.why }),
      ...(w.onwrong && { onwrong: branchIR(w.onwrong) }),
    };
  });

  return {
    kind: 'configuration' as const,
    prompt: s.common.ask,
    species: species.text,
    shells: names,
    ...(d.core && { core: d.core }),
    answer,
    ...(wrong.length && { wrong }),
    hints: s.common.hints,
    ...(s.common.explanation && { explanation: s.common.explanation }),
    ...(s.common.skill && { skill: s.common.skill }),
    ...(s.common.onwrong && { onwrong: branchIR(s.common.onwrong) }),
  };
}

export function parseConfiguration(p: ParserCtx, ln: number): Stmt {
  p.eat('IDENT', 'configuration');
  p.eat('LC');
  p.skipNL();
  let species = '';
  let speciesCol = 1;
  let shells: string | null = null;
  const wrong: WrongAnswer[] = [];
  const common: ExerciseCommon = { ask: '', hints: [] };
  while (!p.check('RC') && !p.check('EOF')) {
    if (parseCommonLine(p, common)) continue;
    if (p.at('species')) {
      p.pos++;
      p.eat('COLON');
      speciesCol = p.peek().col;
      species = p.eatStr();
      p.endStmt();
    } else if (p.at('shells')) {
      p.pos++;
      p.eat('COLON');
      shells = p.eatStr();
      p.endStmt();
    } else if (p.at('wrong')) {
      wrong.push(parseWrong(p));
      p.endStmt();
    } else {
      const t = p.peek();
      const what = t.type === 'IDENT' ? `"${t.raw}"` : t.type;
      throw new CompileError(
        `unexpected ${what} in configuration - use ask/species/shells/wrong/hint/!`,
        t.line,
        t.col
      );
    }
  }
  p.eat('RC');
  return { k: 'configuration', species, speciesCol, shells, wrong, common, ln };
}
