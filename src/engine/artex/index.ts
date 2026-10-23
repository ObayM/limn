import katex from 'katex';
import { texColors, themeTex } from '@/engine/colors';
import { newReport, toMathML, type PNode, type Report } from './emit';

type Parse = (src: string, settings: Record<string, unknown>) => PNode[];

// katex keeps its parser internal. the version is pinned in package.json and
// tests/artex.test.ts asserts the tree shape, so an upgrade breaks loudly there
const parseTree = (katex as unknown as { __parse: Parse }).__parse;

export type ArabicMath = { html: string; fallback: boolean; report: Report };

export function parseTex(src: string): PNode[] {
  return parseTree(texColors(src), { strict: 'ignore', throwOnError: true });
}

// a <math> element never wraps, so a formula that may run past the column is
// cut after each top-level relation, which is where katex breaks latin math
function afterRelations(nodes: PNode[]): PNode[][] {
  const pieces: PNode[][] = [[]];
  nodes.forEach((n, i) => {
    pieces[pieces.length - 1].push(n);
    if (n.type === 'atom' && n.family === 'rel' && i < nodes.length - 1) pieces.push([]);
  });
  return pieces;
}

export function arabicMath(src: string, display: boolean, breakable = false): ArabicMath {
  const report = newReport();
  try {
    const nodes = parseTex(src);
    const mode = display ? ' display="block"' : '';
    const pieces = breakable && !display ? afterRelations(nodes) : [nodes];
    const html = pieces
      .map((piece) => `<math dir="rtl" class="artex"${mode}>${toMathML(piece, report)}</math>`)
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

export function collisions(report: Report): [string, string[]][] {
  return [...report.mapped]
    .filter(([, latin]) => latin.size > 1)
    .map(([ar, latin]) => [ar, [...latin].sort()]);
}

export { indicDigits, arabicLetter } from './notation';
