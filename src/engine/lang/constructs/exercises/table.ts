import type { Stmt, Expr, WrongAnswer, TableCell, ExerciseCommon } from '../../ast';
import { CompileError } from '../../errors';
import { cNum, branchIR, suggest } from '../../emit/helpers';
import type { ParserCtx } from '../../parse/ctx';
import { parseCommonLine, parseWrong } from './common';

export function emitTable(s: Extract<Stmt, { k: 'table' }>) {
  if (!s.common.ask) throw new CompileError('table needs an ask "..."', s.ln);
  if (!s.rows.length) throw new CompileError('table needs at least one row: ...', s.ln);
  const width = s.rows[0].length;
  if (s.vector) {
    if (s.rows.length > 1 || s.header || s.rowLabels)
      throw new CompileError(
        'a vector answer is one vector: line, with no row:, header: or rows: beside it',
        s.ln
      );
    if (width < 2) throw new CompileError('a vector needs at least two components', s.ln);
    if (s.vector === 'ijk' && width > 3)
      throw new CompileError(
        `vector ijk: takes two or three components, this one has ${width}`,
        s.ln
      );
  }
  if (s.rowLabels && s.rowLabels.length !== s.rows.length) {
    throw new CompileError(
      `table rows: has ${s.rowLabels.length} labels for ${s.rows.length} rows`,
      s.ln
    );
  }
  const tolerance = s.tolerance ? cNum(s.tolerance, {}, s.ln) : 1e-6;
  if (tolerance < 0) throw new CompileError('tolerance must not be negative', s.ln);
  let hasBlank = false;
  const wordBlanks: WordUse[] = [];
  if (
    s.vector &&
    s.rows[0].some(
      ({ expr }) => expr.k === 'str' || (expr.k === 'call' && expr.args[0]?.k === 'str')
    )
  )
    throw new CompileError('a vector takes numbers; words go in row: lines', s.ln);
  const cells = s.rows.map((row) => {
    if (row.length !== width) {
      throw new CompileError(
        `this row has ${row.length} cells and the first row has ${width}; every row needs one cell per column, so write "" for an empty one`,
        row[0]?.ln ?? s.ln
      );
    }
    return row.map(({ expr: cellExpr, wrong: wrongLines, ln }) => {
      if (cellExpr.k === 'call' && cellExpr.fn === 'blank') {
        if (cellExpr.args.length !== 1) {
          throw new CompileError('blank(...) takes exactly one expected answer', ln);
        }
        hasBlank = true;
        const arg = cellExpr.args[0];
        if (arg.k === 'str') return wordBlank(arg.v, wrongLines, ln, wordBlanks);
        if (s.bank && arg.k === 'id')
          throw new CompileError(
            `a word blank puts its answer in quotes: blank("${arg.name}")`,
            ln
          );
        const answer = cNum(arg, {}, ln);
        const wrong = wrongLines.map((w) => {
          if ('expr' in w)
            throw new CompileError(
              'a table blank only takes a number, so wrong expr has nothing to match; write wrong <value>',
              w.ln
            );
          const value = cNum(w.value, {}, w.ln);
          if (Math.abs(value - answer) <= tolerance)
            throw new CompileError(`wrong ${value} is also a right answer`, w.ln);
          return {
            value,
            ...(w.why && { why: w.why }),
            ...(w.onwrong && { onwrong: branchIR(w.onwrong) }),
          };
        });
        return { blank: true as const, answer, ...(wrong.length && { wrong }) };
      }
      if (wrongLines.length)
        throw new CompileError('only a blank(...) cell can carry wrong lines', ln);
      if (cellExpr.k === 'str') return { text: cellExpr.v };
      if (cellExpr.k === 'call' && cellExpr.args.length === 1 && cellExpr.args[0].k === 'str')
        throw new CompileError(
          `a given cell is just its words in quotes, "${cellExpr.args[0].v}", with no ${cellExpr.fn}(...); only blank("...") is filled in`,
          ln
        );
      if (cellExpr.k === 'id')
        throw new CompileError(
          `a word in a table goes in quotes: "${cellExpr.name}", and a word blank is blank("${cellExpr.name}")`,
          ln
        );
      return { value: cNum(cellExpr, {}, ln) };
    });
  });
  const labelled = !s.rowLabels && !s.vector && width > 1 && cells.every((row) => 'text' in row[0]);
  const rowLabels = labelled ? cells.map((row) => (row[0] as { text: string }).text) : s.rowLabels;
  const rows = labelled ? cells.map((row) => row.slice(1)) : cells;
  const columns = rows[0].length;
  let header = s.header;
  let corner: string | undefined;
  if (header && rowLabels && header.length === columns + 1) {
    corner = header[0] || undefined;
    header = header.slice(1);
  }
  if (header && header.length !== columns) {
    throw new CompileError(
      rowLabels
        ? `table header has ${header.length} names for ${columns} columns after the row labels; give ${columns}, or ${columns + 1} with the corner first`
        : 'table header length must match row length',
      s.ln
    );
  }
  const bank = s.bank ? checkBank(s.bank, wordBlanks, s.ln) : null;
  const misses = s.misses.map(({ text, why, ln }) => {
    if (!bank)
      throw new CompileError(
        `miss "${text}" explains a bank word put in the wrong cell, and this table has no bank:`,
        ln
      );
    if (!bank.includes(text))
      throw new CompileError(`miss "${text}" isn't in the bank${suggest(text, bank)}`, ln);
    return { text, why };
  });
  if (wordBlanks.length && !bank)
    throw new CompileError(
      `blank("${wordBlanks[0].text}") is words, so the table needs a bank: ["...", ...] listing every word answer, plus any decoys, to pick from`,
      wordBlanks[0].ln
    );
  if (!hasBlank) throw new CompileError('table needs at least one blank(...) cell', s.ln);
  return {
    kind: 'table' as const,
    prompt: s.common.ask,
    ...(header && { header }),
    ...(corner && { corner }),
    ...(rowLabels && { rowLabels }),
    rows,
    ...(bank && { bank }),
    ...(misses.length && { misses }),
    ...(s.vector && { vector: s.vector }),
    tolerance,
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

type WordUse = { text: string; ln: number; wrong?: true };

function wordBlank(
  answerText: string,
  wrongLines: WrongAnswer[],
  ln: number,
  wordBlanks: WordUse[]
) {
  wordBlanks.push({ text: answerText, ln });
  const wrong = wrongLines.map((w) => {
    if ('expr' in w || w.value.k !== 'str')
      throw new CompileError(
        `blank("${answerText}") is filled from the bank, so its wrong lines name a bank word: wrong "..." "why"`,
        w.ln
      );
    if (w.value.v === answerText)
      throw new CompileError(
        `wrong "${answerText}" is this blank's own answer. To explain "${answerText}" put in the wrong cell, write miss "${answerText}" "why" on its own line in the table`,
        w.ln
      );
    wordBlanks.push({ text: w.value.v, ln: w.ln, wrong: true });
    return {
      text: w.value.v,
      ...(w.why && { why: w.why }),
      ...(w.onwrong && { onwrong: branchIR(w.onwrong) }),
    };
  });
  return { blank: true as const, answerText, ...(wrong.length && { wrong }) };
}

function checkBank(bank: string[], wordBlanks: WordUse[], ln: number) {
  if (!wordBlanks.length)
    throw new CompileError(
      'bank: is for word blanks, blank("..."), and this table has none; number blanks are typed',
      ln
    );
  const answers = new Set(wordBlanks.filter((b) => !b.wrong).map((b) => b.text));
  const spare = bank.filter((w) => !answers.has(w));
  const chips = [...bank];
  const need = new Map<string, number>();
  for (const b of wordBlanks) {
    if (b.wrong) {
      if (!bank.includes(b.text))
        throw new CompileError(
          `wrong "${b.text}" isn't in the bank, so the learner can never pick it${suggest(b.text, bank)}`,
          b.ln
        );
      continue;
    }
    if (!chips.includes(b.text)) {
      const typo = suggest(b.text, spare);
      if (typo) throw new CompileError(`blank("${b.text}") isn't in the bank${typo}`, b.ln);
      chips.push(b.text);
    }
    need.set(b.text, (need.get(b.text) ?? 0) + 1);
  }
  for (const [text, n] of need) {
    const have = chips.filter((w) => w === text).length;
    if (have < n) chips.splice(chips.indexOf(text) + 1, 0, ...Array(n - have).fill(text));
  }
  return chips;
}

export function parseTable(p: ParserCtx, ln: number): Stmt {
  p.eat('IDENT', 'table');
  p.eat('LC');
  p.skipNL();
  let header: string[] | null = null;
  let rowLabels: string[] | null = null;
  let bank: string[] | null = null;
  const misses: { text: string; why: string; ln: number }[] = [];
  const rows: TableCell[][] = [];
  let vector: 'tuple' | 'ijk' | null = null;
  let tolerance: Expr | null = null;
  const common: ExerciseCommon = { ask: '', hints: [] };
  while (!p.check('RC') && !p.check('EOF')) {
    if (parseCommonLine(p, common)) continue;
    if (p.at('header')) {
      p.pos++;
      p.eat('COLON');
      header = p.parseStrList();
      p.endStmt();
    } else if (p.at('rows')) {
      p.pos++;
      p.eat('COLON');
      rowLabels = p.parseStrList();
      p.endStmt();
    } else if (p.at('miss')) {
      const line = p.peek().line;
      p.pos++;
      const text = p.eatStr();
      misses.push({ text, why: p.eatStr(), ln: line });
      p.endStmt();
    } else if (p.at('bank')) {
      p.pos++;
      p.eat('COLON');
      bank = p.parseStrList();
      p.endStmt();
    } else if (p.at('row') || p.at('vector')) {
      if (p.at('vector')) {
        p.pos++;
        vector = 'tuple';
        if (p.at('ijk')) {
          p.pos++;
          vector = 'ijk';
        }
      } else p.pos++;
      p.eat('COLON');
      const cells: TableCell[] = [parseTableCell(p)];
      while (p.check('COMMA')) {
        p.pos++;
        cells.push(parseTableCell(p));
      }
      rows.push(cells);
      p.endStmt();
    } else if (p.at('tolerance')) {
      p.pos++;
      p.eat('COLON');
      tolerance = p.parseExpr();
      p.endStmt();
    } else {
      const t = p.peek();
      const what = t.type === 'IDENT' ? `"${t.raw}"` : t.type;
      throw new CompileError(
        `unexpected ${what} in table — use ask/header/rows/row/bank/miss/vector/tolerance/hint/!`,
        t.line,
        t.col
      );
    }
  }
  p.eat('RC');
  return {
    k: 'table',
    header,
    rowLabels,
    rows,
    bank,
    misses,
    vector,
    tolerance,
    common,
    ln,
  };
}

export function parseTableCell(p: ParserCtx): TableCell {
  const ln = p.peek().line;
  const expr = p.parseExpr();
  const wrong: WrongAnswer[] = [];
  if (p.check('LC')) {
    p.pos++;
    p.skipNL();
    while (!p.check('RC') && !p.check('EOF')) {
      if (!p.at('wrong')) {
        const t = p.peek();
        const what = t.type === 'IDENT' ? `"${t.raw}"` : t.type;
        throw new CompileError(
          `unexpected ${what} after a blank, only wrong lines go in its braces`,
          t.line,
          t.col
        );
      }
      wrong.push(parseWrong(p));
      p.endStmt();
    }
    p.eat('RC');
  }
  return { expr, wrong, ln };
}
