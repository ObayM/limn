import katex from 'katex';
import { texColors, themeTex } from '@/engine/colors';
import { newReport, toMathML, unaryAfter, type PNode, type Report } from './emit';
import { bookLetters } from './notation';
import { bookAngles, bookDialect } from './book';
import { bookLettersFor } from './bookLetters';

type Parse = (src: string, settings: Record<string, unknown>) => PNode[];

// katex keeps its parser internal. the version is pinned in package.json and
// tests/artex.test.ts asserts the tree shape, so an upgrade breaks loudly there
const parseTree = (katex as unknown as { __parse: Parse }).__parse;

export type ArabicMath = { html: string; fallback: boolean; report: Report };

export function parseTex(src: string): PNode[] {
  return parseTree(texColors(src), { strict: 'ignore', throwOnError: true });
}

// a <math> element never wraps, so a formula that may run past the column is
// cut after each top-level relation and binary operator, which is where katex
// breaks latin math
function breakPoints(nodes: PNode[]): PNode[][] {
  const pieces: PNode[][] = [[]];
  nodes.forEach((n, i) => {
    pieces[pieces.length - 1].push(n);
    const breaks =
      n.type === 'atom' &&
      (n.family === 'rel' || (n.family === 'bin' && !unaryAfter(nodes, i))) &&
      i < nodes.length - 1;
    if (breaks) pieces.push([]);
  });
  return pieces;
}

export function arabicMath(src: string, display: boolean, breakable = false): ArabicMath {
  const report = newReport();
  try {
    const nodes = parseTex(src);
    const pieces = breakable ? breakPoints(nodes) : [nodes];
    const letters = bookLetters(src);
    const mode = display ? (pieces.length > 1 ? ' displaystyle="true"' : ' display="block"') : '';
    const html = pieces
      .map(
        (piece) => `<math dir="rtl" class="artex"${mode}>${toMathML(piece, report, letters)}</math>`
      )
      .join('<wbr>');
    return { html: themeTex(html), fallback: false, report };
  } catch {
    const html = katex.renderToString(texColors(src), {
      throwOnError: false,
      displayMode: display,
    });
    return { html: `<span dir="ltr">${themeTex(html)}</span>`, fallback: true, report };
  }
}

function breaksBefore(nodes: PNode[]): PNode[][][] {
  const lines: PNode[][][] = [[[]]];
  nodes.forEach((n, i) => {
    if (i > 0 && n.type === 'atom' && n.family === 'rel') lines.push([[]]);
    else if (i > 0 && n.type === 'atom' && /^[+-]$/.test(n.text ?? '') && !unaryAfter(nodes, i))
      lines[lines.length - 1].push([]);
    lines[lines.length - 1].at(-1)!.push(n);
  });
  return lines;
}

export function bookMath(src: string, display: boolean, breakable = false, names?: string): string {
  try {
    const nodes = parseTex(bookAngles(src));
    const letters = bookLettersFor(src, names);
    const report = newReport();
    const lines = breakable ? breaksBefore(nodes) : [[nodes]];
    const whole = lines.flat().length === 1;
    const mode = !display ? '' : whole ? ' display="block"' : ' displaystyle="true"';
    const math = (piece: PNode[]) => {
      const inner = toMathML(piece, report, letters, bookDialect);
      const joined =
        piece[0] === nodes[0]
          ? inner
          : inner.replace(/^<mo( form="prefix")?>/, '<mo form="infix">');
      return `<math dir="rtl" class="artex book"${mode}>${joined}</math>`;
    };
    const html = whole
      ? math(nodes)
      : lines
          .map((pieces) => `<span class="book-line">${pieces.map(math).join('<wbr>')}</span>`)
          .join('<wbr>');
    return themeTex(html);
  } catch {
    return arabicMath(src, display, breakable).html;
  }
}

export function collisions(report: Report): [string, string[]][] {
  return [...report.mapped]
    .filter(([, latin]) => latin.size > 1)
    .map(([ar, latin]) => [ar, [...latin].sort()]);
}

export { indicDigits, arabicLetter } from './notation';
