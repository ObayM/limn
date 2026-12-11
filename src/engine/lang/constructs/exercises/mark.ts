import type { Stmt, ExerciseCommon, MarkMiss, PassageLine } from '../../ast';
import { CompileError } from '../../errors';
import { branchIR, suggest } from '../../emit/helpers';
import type { ParserCtx } from '../../parse/ctx';
import { parseCommonLine } from './common';

type Segment = { text: string; unit?: number };
type Piece = { text: string; marked: boolean; at: number };
type Unit = { text: string; marked: boolean; line: number };

const MAX_WORDS = 150;
const SPLIT_MATH =
  'Give the part to tap its own math, like $7 + 5 =$ [[$13$]], or wrap all of it: [[$x^2$]]';
const PUNCT = '.,;:!?()\\[\\]{}"\'«»“”‘’…–—،؛؟';
const EDGES = new RegExp(`^([${PUNCT}]*)(.*?)([${PUNCT}]*)$`, 'su');
const CHUNKS = /(?:\$\$[^$]*\$\$|\$[^$]*\$|[^\s$]|\$)+|\s+/g;
const MATH = /\$\$[^$]*\$\$|\$[^$]*\$/g;
const EMPHASIS =
  /\*\*([^*]+)\*\*|(?<![\w*])\*([^\s*][^*]*?)\*(?![\w*])|==([^=]+)==|<(?:mark|b|strong|u)>([^<]*)<\/(?:mark|b|strong|u)>/;
const LOOKALIKE = /\{\{([^{}]+)\}\}|(?<!\[)\[([^[\]]+)\](?!\])/;

const words = (text: string) => text.split(/\s+/).filter(Boolean);
const norm = (text: string) => words(text).join(' ').toLowerCase();
const blankMath = (text: string) => text.replace(MATH, (m) => ' '.repeat(m.length));

function pieces(line: PassageLine): Piece[] {
  const at = (i: number) => line.col + 2 + i;
  const fail = (msg: string, i: number): never => {
    throw new CompileError(msg, line.ln, at(i));
  };
  const out: Piece[] = [];
  let inMath = false;
  let open: number | null = null;
  let from = 0;
  const t = line.text;
  for (let i = 0; i < t.length; i++) {
    if (t[i] === '$') {
      if (t[i + 1] === '$') i++;
      if (inMath || t.includes('$', i + 1)) inMath = !inMath;
    } else if (t.startsWith('[[', i)) {
      if (inMath) fail(`a mark cannot start inside $...$. ${SPLIT_MATH}`, i);
      if (open !== null)
        fail('marks cannot nest. Close the first [[...]] before opening another', i);
      if (i > from) out.push({ text: t.slice(from, i), marked: false, at: from });
      open = i;
      from = i + 2;
      i++;
    } else if (t.startsWith(']]', i)) {
      if (inMath) fail(`a mark cannot end inside $...$. ${SPLIT_MATH}`, i);
      if (open === null) fail(']] closes a mark that was never opened with [[', i);
      if (!t.slice(from, i).trim())
        fail('this mark is empty. Put the words to tap inside [[...]]', open!);
      out.push({ text: t.slice(from, i), marked: true, at: from });
      open = null;
      from = i + 2;
      i++;
    }
  }
  if (open !== null)
    fail('[[ is never closed on this line. A mark opens and closes on the same > line', open);
  if (from < t.length) out.push({ text: t.slice(from), marked: false, at: from });
  return out;
}

function checkEmphasis(line: PassageLine) {
  const hit = EMPHASIS.exec(blankMath(line.text));
  if (!hit) return;
  const inner = hit.slice(1).find((g) => g !== undefined)!;
  throw new CompileError(
    `${hit[0]} is markdown emphasis, not a mark. Wrap the words to tap in [[...]], like [[${inner}]]`,
    line.ln,
    line.col + 2 + hit.index
  );
}

function splitEdges(text: string) {
  const [, lead, core, trail] = EDGES.exec(text)!;
  return { lead, core, trail };
}

function wordSegments(pcs: Piece[], units: Unit[], line: number): Segment[] {
  const out: Segment[] = [];
  const plain = (text: string) => {
    if (!text) return;
    const last = out[out.length - 1];
    if (last && last.unit === undefined) last.text += text;
    else out.push({ text });
  };
  const unit = (text: string, marked: boolean) => {
    const { lead, core, trail } = splitEdges(text);
    if (!core) return plain(text);
    plain(lead);
    out.push({ text: core, unit: units.length });
    units.push({ text: core, marked, line });
    plain(trail);
  };
  for (const p of pcs) {
    if (p.marked) {
      const lead = p.text.match(/^\s*/)![0];
      const trail = p.text.match(/\s*$/)![0];
      plain(lead);
      unit(p.text.trim(), true);
      plain(trail);
      continue;
    }
    for (const chunk of p.text.match(CHUNKS) ?? []) {
      if (/^\s/.test(chunk)) plain(chunk);
      else unit(chunk, false);
    }
  }
  return out;
}

function lineSegments(pcs: Piece[], line: PassageLine, units: Unit[], n: number): Segment[] {
  const marks = pcs.filter((p) => p.marked);
  const outside = pcs.filter((p) => !p.marked && p.text.trim());
  if (marks.length > 1 || (marks.length && outside.length))
    throw new CompileError(
      'with by: line a mark wraps the whole line, like > [[x = 3]]. To mark single words, drop by: line',
      line.ln,
      line.col + 2 + (marks.length > 1 ? marks[1].at : outside[0].at)
    );
  const text = marks.length ? line.text.replace(/\[\[|\]\]/g, '') : line.text;
  if (!text.trim()) return [];
  const indent = text.match(/^\s*/)![0];
  const core = text.trim();
  units.push({ text: core, marked: marks.length > 0, line: n });
  return [...(indent ? [{ text: indent }] : []), { text: core, unit: units.length - 1 }];
}

function resolveMiss(m: MarkMiss, units: Unit[], byLine: boolean): number[] {
  const fail = (msg: string): never => {
    throw new CompileError(`miss "${m.words}": ${msg}`, m.ln, m.col);
  };
  const want = byLine ? norm(m.words) : norm(splitEdges(m.words.trim()).core);
  if (!want) fail('name the wrong words to explain, like miss "37.2" "why"');
  if (byLine) {
    const hits = units.flatMap((u, i) => (norm(u.text).includes(want) ? [i] : []));
    if (!hits.length) fail('no line of the passage contains these words');
    if (hits.length > 1)
      fail(
        `lines ${hits.map((i) => units[i].line + 1).join(' and ')} both contain it. Quote more of the line you mean`
      );
    return hits;
  }
  const found: number[] = [];
  for (let i = 0; i < units.length; i++) {
    let joined = '';
    for (let j = i; j < units.length && joined.length < want.length; j++) {
      joined = joined ? `${joined} ${norm(units[j].text)}` : norm(units[j].text);
      if (joined === want) for (let k = i; k <= j; k++) found.push(k);
    }
  }
  if (!found.length) {
    const inside = units.find((u) => norm(u.text).includes(want));
    if (inside?.marked)
      fail(
        `it is inside the mark [[${inside.text}]], so tapping it is right. A miss explains a wrong tap`
      );
    if (inside) fail(`a miss names whole words, and this is only part of "${inside.text}"`);
    const cands = units.filter((u) => !u.marked).map((u) => u.text);
    fail(`no word in the passage reads like that${suggest(m.words, cands)}`);
  }
  return [...new Set(found)];
}

export function emitMark(s: Extract<Stmt, { k: 'mark' }>) {
  if (!s.common.ask)
    throw new CompileError('mark needs an ask "..." telling the learner what to tap', s.ln);
  if (!s.lines.length) {
    if (s.common.ask.includes('[['))
      throw new CompileError(
        'the passage goes in > lines under the ask, not inside it. Keep the ask a plain question',
        s.ln
      );
    throw new CompileError(
      'mark needs its passage as > lines under the ask, with the right words wrapped in [[...]]',
      s.ln
    );
  }
  const by = s.by?.value ?? 'word';
  if (by !== 'word' && by !== 'line')
    throw new CompileError(
      `by: takes word or line, not "${by}"${suggest(by, ['word', 'line'])}`,
      s.by!.ln,
      s.by!.col
    );
  const byLine = by === 'line';

  const units: Unit[] = [];
  const lines = s.lines.map((line, n) => {
    if (!byLine) checkEmphasis(line);
    const pcs = pieces(line);
    return byLine ? lineSegments(pcs, line, units, n) : wordSegments(pcs, units, n);
  });

  const total = s.lines.reduce(
    (sum, l) => sum + words(l.text.replace(/\[\[|\]\]/g, ' ')).length,
    0
  );
  if (total > MAX_WORDS)
    throw new CompileError(
      `this passage is ${total} words. Keep it to about 120 so it fits on a phone, and quote only the part that matters`,
      s.ln
    );

  const right = units.flatMap((u, i) => (u.marked ? [i] : []));
  if (!right.length) {
    if (byLine)
      throw new CompileError(
        'no line is marked. With by: line, wrap the whole right line in [[...]], like > [[the wrong step]], or nothing could be right',
        s.ln
      );
    for (const line of s.lines) {
      const hit = LOOKALIKE.exec(blankMath(line.text));
      if (hit)
        throw new CompileError(
          `nothing is marked. ${hit[0]} is not a mark: wrap the words to tap in two square brackets, like [[${hit[1] ?? hit[2]}]]`,
          line.ln,
          line.col + 2 + hit.index
        );
    }
    throw new CompileError(
      'mark needs the right words wrapped in [[...]]. None are marked, so nothing could be right',
      s.ln
    );
  }
  if (units.length < 2)
    throw new CompileError(
      'the passage needs at least two things to tap, or there is no choice to make',
      s.ln
    );
  if (right.length * 2 > units.length) {
    const what = byLine ? 'lines' : 'words';
    throw new CompileError(
      `${right.length} of ${units.length} ${what} are marked, so tapping everything nearly wins. Mark only what matters, under half of the ${what}`,
      s.ln
    );
  }

  const taken = new Map<number, string>();
  const misses = s.misses.map((m) => {
    const hit = resolveMiss(m, units, byLine);
    const marked = hit.find((i) => units[i].marked);
    if (marked !== undefined)
      throw new CompileError(
        `miss "${m.words}": "${units[marked].text}" is marked as right. A miss explains a wrong tap, on words outside [[...]]`,
        m.ln,
        m.col
      );
    for (const i of hit) {
      const before = taken.get(i);
      if (before !== undefined)
        throw new CompileError(
          `miss "${m.words}" and miss "${before}" both name "${units[i].text}"`,
          m.ln,
          m.col
        );
      taken.set(i, m.words);
    }
    return {
      units: hit,
      ...(m.why && { why: m.why }),
      ...(m.onwrong && { onwrong: branchIR(m.onwrong) }),
    };
  });

  return {
    kind: 'mark' as const,
    prompt: s.common.ask,
    by: by as 'word' | 'line',
    lines,
    right,
    ...(misses.length && { misses }),
    hints: s.common.hints,
    ...(s.common.explanation && { explanation: s.common.explanation }),
    ...(s.common.skill && { skill: s.common.skill }),
    ...(s.common.onwrong && { onwrong: branchIR(s.common.onwrong) }),
  };
}

function parseMiss(p: ParserCtx): MarkMiss {
  const t = p.peek();
  p.pos++;
  if (!p.check('STR'))
    throw new CompileError(
      'miss takes the wrong words in quotes, then why: miss "37.2" "why"',
      t.line,
      t.col
    );
  const col = p.peek().col;
  const miss: MarkMiss = { words: p.eatStr(), ln: t.line, col };
  if (p.check('STR')) miss.why = p.eatStr();
  if (p.check('ARROW')) {
    p.pos++;
    const slide = p.eatStr();
    let retry = false;
    if (p.at('retry')) {
      p.pos++;
      retry = true;
    }
    miss.onwrong = { slide, retry };
  }
  if (!miss.why && !miss.onwrong)
    throw new CompileError(
      `miss "${miss.words}" needs a "why", shown when the learner taps those words`,
      t.line,
      t.col
    );
  return miss;
}

const ANSWER_WORDS = new Set(['answer', 'answers', 'correct', 'right', 'marks']);

export function parseMark(p: ParserCtx, ln: number): Stmt {
  p.eat('IDENT', 'mark');
  p.eat('LC');
  p.skipNL();
  const lines: PassageLine[] = [];
  const misses: MarkMiss[] = [];
  let by: { value: string; ln: number; col: number } | null = null;
  const common: ExerciseCommon = { ask: '', hints: [] };
  while (!p.check('RC') && !p.check('EOF')) {
    if (parseCommonLine(p, common)) continue;
    const t = p.peek();
    if (t.type === 'PROSE') {
      lines.push({ text: t.raw, ln: t.line, col: t.col });
      p.pos++;
      p.skipNL();
    } else if (p.at('by')) {
      p.pos++;
      p.eat('COLON');
      const v = p.peek();
      if (v.type !== 'IDENT' && v.type !== 'STR')
        throw new CompileError('by: takes word or line', v.line, v.col);
      p.pos++;
      by = { value: v.raw, ln: v.line, col: v.col };
      p.endStmt();
    } else if (p.at('miss')) {
      misses.push(parseMiss(p));
      p.endStmt();
    } else if (t.type === 'IDENT' && ANSWER_WORDS.has(t.raw)) {
      throw new CompileError(
        `mark has no ${t.raw} line. The answer lives in the passage: wrap the right words in [[...]]`,
        t.line,
        t.col
      );
    } else {
      const what = t.type === 'IDENT' ? `"${t.raw}"` : t.type;
      throw new CompileError(
        `unexpected ${what} in mark. The passage goes in > lines; the other lines are ask, by:, miss, hint and !`,
        t.line,
        t.col
      );
    }
  }
  p.eat('RC');
  return { k: 'mark', by, lines, misses, common, ln };
}
