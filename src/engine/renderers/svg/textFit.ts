const LATIN_EM = 0.55;
const OTHER_EM = 0.42;
const WRAP_EM = 0.6;
export const EDGE = 3;

export function textWidth(text: string, size: number): number {
  let em = 0;
  for (const ch of text) em += ch.charCodeAt(0) < 0x250 ? LATIN_EM : OTHER_EM;
  return em * size;
}

export function wrapWords(text: string, size: number, max: number): string[] {
  const per = size * WRAP_EM;
  if (text.length * per <= max) return [text];
  const lines: string[] = [];
  let line = '';
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const next = line ? `${line} ${word}` : word;
    if (line && next.length * per > max) {
      lines.push(line);
      line = word;
    } else line = next;
  }
  if (line) lines.push(line);
  return lines;
}

export function keepInFrame(x: number, width: number, W: number): number {
  if (width >= W - 2 * EDGE) return W / 2;
  return Math.min(Math.max(x, EDGE + width / 2), W - EDGE - width / 2);
}
