import {
  flat,
  isDigit,
  isDot,
  esc,
  list,
  symbol,
  type Dialect,
  type PNode,
  type Writer,
} from './emit';
import { UNIT_VECTOR_OTHER, UNIT_VECTORS, indicDigits } from './notation';
import {
  BOOK_INVERSES,
  BOOK_OPERATORS,
  BOOK_SETS,
  BOOK_SHAPES,
  bookWords,
  primed,
} from './bookLetters';

const space = (em: number) => `<mspace width="${em}em"></mspace>`;
const THIN = space(0.1667);
const HALF_ARROW = '↼';
const ARABIC_CHAR = /^[\p{Script=Arabic}ـ\p{M}]$/u;
const ANGLE =
  /(\d+)\s*\^\s*(?:\{\s*\\circ\s*\}|\\circ)(?:\\[,;:\s]|\s|~)*(\d+)\s*(?:'|\^\{?\\prime\}?)(?!')(?:\\[,;:\s]|\s|~)*(?:(\d+(?:\.\d+)?)\s*(?:''|\^\{\\prime\\prime\}))?/g;

export const bookAngles = (tex: string) =>
  tex.replace(
    ANGLE,
    (_, degrees: string, minutes: string, seconds?: string) =>
      `${seconds ? `${seconds}^{\\prime\\prime}\\;` : ''}${minutes}^{\\prime}\\;${degrees}^{\\circ}`
  );

const isLatin = (n: PNode | undefined) =>
  (n?.type === 'mathord' || n?.type === 'textord') && /^[a-zA-Z]$/.test(n.text ?? '');
const isArabic = (n: PNode | undefined) =>
  n?.type === 'textord' && ARABIC_CHAR.test(n.text ?? '') && !isIndic(n);
const isIndic = (n: PNode | undefined) => n?.type === 'textord' && /^[٠-٩]$/.test(n.text ?? '');
const isNumeral = (n: PNode | undefined) => isDigit(n) || isIndic(n);
const isPoint = (n: PNode | undefined) => isDot(n) || (n?.type === 'textord' && n.text === '٫');
const isComma = (n: PNode | undefined) =>
  n?.type === 'atom' && n.family === 'punct' && (n.text === ',' || n.text === '،');
const isParen = (n: PNode | undefined) =>
  n?.type === 'atom' && (n.family === 'open' || n.family === 'close');
const isBar = (n: PNode | undefined) =>
  n?.type === 'textord' && /^(\||\\\||\\vert|\\Vert)$/.test(n.text ?? '');
const isThousands = (n: PNode | undefined) =>
  n?.type === 'ordgroup' && flat(n.body).length === 1 && isComma(flat(n.body)[0]);

const only = (x: PNode | undefined) => {
  const nodes = flat(x);
  return nodes.length === 1 ? nodes[0] : undefined;
};

function numberRun(nodes: PNode[], from: number) {
  let i = from;
  let run = '';
  for (; ; i++) {
    if (isNumeral(nodes[i])) run += nodes[i].text;
    else if (isPoint(nodes[i]) && isNumeral(nodes[i + 1])) run += '٫';
    else if (run && isThousands(nodes[i]) && isDigit(nodes[i + 1])) run += '٬';
    else break;
  }
  return run && { html: `<mn>${indicDigits(run)}</mn>`, next: i };
}

const raisedDigit = (n: PNode | undefined) => {
  const base = n?.type === 'supsub' ? only(n.base) : undefined;
  return isNumeral(base) ? base : undefined;
};

function raisedNumber(nodes: PNode[], from: number, w: Writer) {
  let i = from;
  while (isNumeral(nodes[i]) || isPoint(nodes[i]) || isThousands(nodes[i])) i++;
  const last = raisedDigit(nodes[i]);
  if (i === from || !last) return null;
  const base = { type: 'ordgroup', body: [...nodes.slice(from, i), last] };
  return { html: w.group([{ ...nodes[i], base }]), next: i + 1 };
}

function arabicRun(nodes: PNode[], from: number) {
  let i = from;
  while (isArabic(nodes[i])) i++;
  if (i === from) return null;
  const run = nodes
    .slice(from, i)
    .map((n) => n.text)
    .join('');
  return { html: `<mi>${BOOK_SHAPES[run] ?? run}</mi>`, next: i };
}

const fence = (n: PNode, attributes: string) =>
  `<mo ${attributes} stretchy="false">${esc(symbol(n.text ?? ''))}</mo>`;

const written = (words: string) =>
  `<mtext>${esc(indicDigits(words)).replace(/^ | $/g, '\u00a0')}</mtext>`;

const halfArrow = (inner: string) =>
  `<mover accent="true">${inner}<mo stretchy="true">${HALF_ARROW}</mo></mover>`;

const bookOperator = (name: string) => {
  if (name === 'ln') return `<msub><mi>${BOOK_OPERATORS.log}</mi><mi>هـ</mi></msub>`;
  if (BOOK_INVERSES[name])
    return `<msup><mi>${BOOK_OPERATORS[BOOK_INVERSES[name]]}</mi><mrow><mo form="prefix">−</mo><mn>١</mn></mrow></msup>`;
  return BOOK_OPERATORS[name] ? `<mi>${BOOK_OPERATORS[name]}</mi>` : null;
};

export const bookDialect: Dialect = {
  run: (nodes, i, w) => raisedNumber(nodes, i, w) || numberRun(nodes, i) || arabicRun(nodes, i),

  gap(prev, n) {
    const base = n.type === 'supsub' ? only(n.base) : n;
    if (!prev || !isLatin(base)) return '';
    if (isNumeral(prev)) return space(0.08);
    if (isLatin(prev)) return space(0.14);
    return prev.type === 'supsub' && prev.base?.type !== 'op' ? space(0.16) : '';
  },

  node(n, w) {
    const inner = list(n.body);
    switch (n.type) {
      case 'supsub': {
        const base = only(n.base);
        const sup = flat(n.sup);
        const primes = sup.findIndex((s) => s.text !== '\\prime');
        const count = primes < 0 ? sup.length : primes;
        const named = base && (isLatin(base) || isArabic(base));
        if (named && count > 0 && count <= 3) {
          const plain = isLatin(base) ? w.letter(base.text ?? '') : w.seq([base]);
          const letter = plain.replace('</mi>', `${primed('', count)}</mi>`);
          const rest = sup.slice(count);
          if (n.sub && rest.length)
            return `<msubsup>${letter}${w.group(n.sub)}${w.group(rest)}</msubsup>`;
          if (n.sub) return `<msub>${letter}${w.group(n.sub)}</msub>`;
          return rest.length ? `<msup>${letter}${w.group(rest)}</msup>` : letter;
        }
        if (n.base && n.sup && !n.sub && isLatin(sup[0]))
          return `<msup>${w.group(n.base)}<mrow>${space(0.14)}${w.seq(sup)}</mrow></msup>`;
        return null;
      }
      case 'op':
        return n.symbol || n.body ? null : bookOperator((n.name ?? '').slice(1));
      case 'operatorname':
        return `<mi>${esc(bookWords(w.text(inner)))}</mi>`;
      case 'mathord':
        return n.text === '\\pi' ? '<mi>π</mi>' : null;
      case 'textord':
        if (isBar(n)) return fence(n, 'lspace="0em" rspace="0em"');
        if (n.text === '%' || n.text === '\\%') return '<mi>٪</mi>';
        return n.text === '\\angle' || n.text === '\\triangle'
          ? `<mi>${n.text === '\\angle' ? '∠' : '△'}</mi>${THIN}`
          : null;
      case 'atom':
        if (isParen(n)) return fence(n, `form="${n.family === 'open' ? 'prefix' : 'postfix'}"`);
        return isComma(n) ? '<mo class="comma" lspace="0.1667em" rspace="0.1667em">،</mo>' : null;
      case 'accent': {
        const base = only(n.base);
        if (n.label === '\\vec' || n.label === '\\overrightarrow') return halfArrow(w.line(n.base));
        if (n.label === '\\hat' && base && (isLatin(base) || /^\\[ij]math$/.test(base.text ?? '')))
          return halfArrow(
            `<mi>${UNIT_VECTORS[(base.text ?? '').replace(/^\\|math$/g, '')] ?? UNIT_VECTOR_OTHER}</mi>`
          );
        return n.label === '\\bar'
          ? `<mover accent="true">${w.line(n.base)}<mo stretchy="true">‾</mo></mover>`
          : null;
      }
      case 'genfrac':
        return n.hasBarLine === false && n.leftDelim === '('
          ? `<mmultiscripts><mi>ق</mi>${w.group(n.denom)}<mrow></mrow><mprescripts></mprescripts><mrow></mrow>${w.group(n.numer)}</mmultiscripts>`
          : null;
      case 'text': {
        const words = w.text(inner);
        const unit = bookWords(words) !== words && !words.startsWith(' ');
        return (unit ? space(0.2778) : '') + written(bookWords(words));
      }
      case 'font': {
        const letters = flat(n.body);
        const word = letters.every(isLatin) ? letters.map((l) => l.text).join('') : '';
        if (n.font === 'mathbb' && BOOK_SETS[word]) return `<mi>${BOOK_SETS[word]}</mi>`;
        if (n.font !== 'mathrm' || word === 'd' || !/[a-z]/.test(word)) return null;
        return bookWords(word) === word ? null : space(0.2778) + written(bookWords(word));
      }
      default:
        return null;
    }
  },
};
