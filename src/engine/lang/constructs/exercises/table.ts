import type { Stmt } from '../../ast';
import { CompileError } from '../../errors';
import { cNum, branchIR } from '../../emit/helpers';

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
  if (s.header && s.header.length !== width) {
    throw new CompileError('table header length must match row length', s.ln);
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
  const rows = s.rows.map((row) => {
    if (row.length !== width) {
      throw new CompileError('every table row must have the same number of cells', s.ln);
    }
    return row.map(({ expr: cellExpr, wrong: wrongLines, ln }) => {
      if (cellExpr.k === 'call' && cellExpr.fn === 'blank') {
        if (cellExpr.args.length !== 1) {
          throw new CompileError('blank(...) takes exactly one expected answer', s.ln);
        }
        hasBlank = true;
        const answer = cNum(cellExpr.args[0], {}, s.ln);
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
      return { value: cNum(cellExpr, {}, s.ln) };
    });
  });
  if (!hasBlank) throw new CompileError('table needs at least one blank(...) cell', s.ln);
  return {
    kind: 'table' as const,
    prompt: s.common.ask,
    ...(s.header && { header: s.header }),
    ...(s.rowLabels && { rowLabels: s.rowLabels }),
    rows,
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
