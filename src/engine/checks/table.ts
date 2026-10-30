import { parseNumber } from './number';

type BlankWrong = { value: number; why?: string; onwrong?: { slide: string; retry?: boolean } };
type Blank = { blank: true; answer: number; wrong?: BlankWrong[] };
type Table = { rows: ({ value: number } | Blank)[][]; tolerance: number };

export const tableBlanks = (ex: Table): Blank[] =>
  ex.rows.flat().filter((cell): cell is Blank => 'blank' in cell);

export const blankHit = (ex: { tolerance: number }, typed: unknown, target: number) =>
  Math.abs(parseNumber(typed) - target) <= ex.tolerance;
