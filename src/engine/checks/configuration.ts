interface Boxed {
  answer: readonly string[];
  wrong?: readonly { cells: readonly string[] }[];
}

const same = (a: readonly string[], b: unknown): boolean =>
  Array.isArray(b) && a.length === b.length && a.every((c, i) => c === b[i]);

export const isConfiguration = (ex: Boxed, v: unknown): boolean => same(ex.answer, v);

export const wrongConfigurationHit =
  (_ex: Boxed, v: unknown) =>
  (w: { cells: readonly string[] }): boolean =>
    same(w.cells, v);

export function nextCell(cell: string): string {
  if (cell === '0') return '1';
  if (cell === '1') return '2';
  return '0';
}

export function tapBox(value: readonly string[], shell: number, box: number): string[] {
  return value.map((cells, i) =>
    i === shell ? cells.slice(0, box) + nextCell(cells[box]) + cells.slice(box + 1) : cells
  );
}
