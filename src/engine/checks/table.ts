import { parseNumber } from './number';

type Branch = { slide: string; retry?: boolean };
type NumberBlank = {
  blank: true;
  answer: number;
  wrong?: { value: number; why?: string; onwrong?: Branch }[];
};
type WordBlank = {
  blank: true;
  answerText: string;
  wrong?: { text: string; why?: string; onwrong?: Branch }[];
};
type Blank = NumberBlank | WordBlank;
type Cell = { value: number } | { text: string } | Blank;
type Miss = { text: string; why: string };
type Table = { rows: Cell[][]; tolerance: number; bank?: string[]; misses?: Miss[] };
type BlankWrong = { value: number } | { text: string };

export const tableBlanks = (ex: Table): Blank[] =>
  ex.rows.flat().filter((cell): cell is Blank => 'blank' in cell);

export const isWordBlank = (b: Blank): b is WordBlank => 'answerText' in b;

export const blankHit = (ex: { tolerance: number }, typed: unknown, target: number | string) =>
  typeof target === 'string'
    ? typed === target
    : Math.abs(parseNumber(typed) - target) <= ex.tolerance;

export const blankAnswer = (b: Blank): number | string =>
  isWordBlank(b) ? b.answerText : b.answer;

export const wrongTarget = (w: BlankWrong): number | string => ('text' in w ? w.text : w.value);

export const blankWrongs = (b: Blank): (BlankWrong & { why?: string; onwrong?: Branch })[] =>
  b.wrong ?? [];

export function bankLeft(ex: Table, v: unknown): string[] {
  const left = [...(ex.bank ?? [])];
  tableBlanks(ex).forEach((b, i) => {
    if (!isWordBlank(b) || !Array.isArray(v)) return;
    const at = left.indexOf(v[i]);
    if (at >= 0) left.splice(at, 1);
  });
  return left;
}

export function putWord(ex: Table, v: unknown, blank: number, word: string): string[] {
  const next = tableBlanks(ex).map((_, i) =>
    Array.isArray(v) && typeof v[i] === 'string' ? v[i] : ''
  );
  next[blank] = word;
  return next;
}

export const tableMissHit = (ex: Table, v: unknown) => (m: Miss) =>
  Array.isArray(v) &&
  tableBlanks(ex).some((b, i) => isWordBlank(b) && v[i] === m.text && b.answerText !== m.text);
