export const FONT = 14;
export const GLYPH = 0.62;
export const CHAR = FONT * GLYPH;
export const LINE = 18;
export const BASELINE = 0.35 * FONT;
export const REF_WIDTH = 600;
export const INK = 'var(--color-neutral-800)';
export const EDGE = 'var(--color-neutral-400)';
export const MUTED = 'var(--color-neutral-500)';

export const round = (v: number) => Math.round(v * 100) / 100;

export const isFormula = (text: string) =>
  text.length > 1 && text.startsWith('$') && text.endsWith('$');

export function texChars(tex: string): number {
  return tex
    .slice(1, -1)
    .replace(/\\(frac|dfrac)/g, '')
    .replace(/\\[a-zA-Z]+/g, 'x')
    .replace(/[{}^_\s]/g, '').length;
}

export function wrap(text: string, width: number): string[] {
  const lines: string[] = [];
  let line = '';
  for (const word of text.split(/\s+/).filter(Boolean)) {
    if (line && line.length + 1 + word.length > width) {
      lines.push(line);
      line = word;
    } else line = line ? `${line} ${word}` : word;
  }
  if (line) lines.push(line);
  return lines;
}

export function balanced(text: string, width: number): string[] {
  const rows = wrap(text, width).length;
  let w = width;
  while (w > longestWord(text) && wrap(text, w - 1).length === rows) w--;
  return wrap(text, w);
}

export const longestWord = (text: string) => Math.max(0, ...text.split(/\s+/).map((w) => w.length));
