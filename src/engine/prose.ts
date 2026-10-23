import { MEMORY_REF } from '@/engine/runtime/memory';

export type Align = 'start' | 'center' | 'end' | null;

export type ProseBlock =
  | { kind: 'p'; text: string }
  | { kind: 'math'; tex: string }
  | { kind: 'list'; ordered: boolean; start: number; items: string[]; tight?: true }
  | {
      kind: 'table';
      head: string[] | null;
      align: Align[];
      rows: string[][];
      tight?: true;
    };

type MathState = '' | '$' | '$$';

const DISPLAY_ONLY = /^\$\$([^$]+)\$\$$/;
const BULLET = /^- +(\S.*)$/;
const NUMBERED = /^(\d{1,9})\. +(\S.*)$/;
const BARE_MARKER = /^(?:-|\d{1,9}\.)\s*$/;
const DELIMITER = /^:?-+:?$/;
const MEMORY = new RegExp(MEMORY_REF.source, 'y');

function dollar(line: string, i: number, state: MathState): [MathState, number] {
  MEMORY.lastIndex = i;
  const ref = MEMORY.exec(line);
  if (ref) return [state, ref[0].length];
  const double = line[i + 1] === '$';
  if (state === '') return double ? ['$$', 2] : ['$', 1];
  if (state === '$$') return double ? ['', 2] : ['$$', 1];
  return ['', 1];
}

function mathAfter(line: string, from: MathState): MathState {
  let state = from;
  for (let i = 0; i < line.length; i++) {
    if (line[i] !== '$') continue;
    const [next, used] = dollar(line, i, state);
    state = next;
    i += used - 1;
  }
  return state;
}

function splitCells(line: string): string[] {
  const out: string[] = [];
  let cur = '';
  let state: MathState = '';
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (c === '$') {
      const [next, used] = dollar(line, i, state);
      cur += line.slice(i, i + used);
      state = next;
      i += used - 1;
    } else if (state === '' && c === '\\' && line[i + 1] === '|') {
      cur += '|';
      i++;
    } else if (state === '' && c === '|') {
      out.push(cur);
      cur = '';
    } else {
      cur += c;
    }
  }
  out.push(cur);
  return out;
}

function tableCells(line: string): string[] | null {
  const pieces = splitCells(line.trim());
  if (pieces.length < 3 || pieces[0] !== '' || pieces[pieces.length - 1] !== '') return null;
  return pieces.slice(1, -1).map((c) => c.trim());
}

function alignOf(cell: string): Align {
  const left = cell.startsWith(':');
  const right = cell.endsWith(':');
  if (left && right) return 'center';
  if (left) return 'start';
  if (right) return 'end';
  return null;
}

function buildTable(rows: string[][]): Extract<ProseBlock, { kind: 'table' }> {
  const hasHead = rows.length >= 2 && rows[1].every((c) => DELIMITER.test(c));
  const head = hasHead ? rows[0] : null;
  const body = hasHead ? rows.slice(2) : rows;
  const width = Math.max(...[...(head ? [head] : []), ...body].map((r) => r.length));
  const pad = (r: string[]) => [...r, ...Array<string>(width - r.length).fill('')];
  const delimiter = hasHead ? rows[1] : [];
  return {
    kind: 'table',
    head: head && pad(head),
    align: Array.from({ length: width }, (_, c) => (delimiter[c] ? alignOf(delimiter[c]) : null)),
    rows: body.map(pad),
  };
}

type OpenList = { ordered: boolean; start: number; items: string[]; indent: number };

export function displayMath(chunk: string): string | null {
  return chunk.trim().match(DISPLAY_ONLY)?.[1] ?? null;
}

const TEX_TOKEN = /\\[a-zA-Z]+|\\[\s\S]|[\s\S]/g;

export function displayFractions(tex: string): string {
  const groups: boolean[] = [];
  let scripts = 0;
  let scriptNext = false;
  return tex.replace(TEX_TOKEN, (token) => {
    if (token === '^' || token === '_') {
      scriptNext = true;
      return token;
    }
    if (/^\s$/.test(token)) return token;
    const script = scriptNext;
    scriptNext = false;
    if (token === '{') {
      groups.push(script);
      if (script) scripts++;
    } else if (token === '}') {
      if (groups.pop()) scripts--;
    } else if (token === '\\frac' && !script && scripts === 0) {
      return '\\dfrac';
    }
    return token;
  });
}

function chunkBlocks(chunk: string): ProseBlock[] {
  const tex = displayMath(chunk);
  if (tex !== null) return [{ kind: 'math', tex }];

  const lines = chunk.split('\n');
  const open: boolean[] = [];
  let state: MathState = '';
  for (const line of lines) {
    open.push(state !== '');
    state = mathAfter(line, state);
  }

  const out: ProseBlock[] = [];
  let para: string[] | null = null;
  let list: OpenList | null = null;

  const flushPara = () => {
    const text = para?.join('\n').trim();
    if (text) out.push({ kind: 'p', text });
    para = null;
  };
  const flushList = () => {
    if (list) {
      const { ordered, start, items } = list;
      const tight = out[out.length - 1]?.kind === 'p';
      out.push({ kind: 'list', ordered, start, items, ...(tight && { tight: true as const }) });
    }
    list = null;
  };
  const extendItem = (target: OpenList, line: string) => {
    target.items[target.items.length - 1] += `\n${line.trim()}`;
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];

    if (open[i]) {
      if (list) extendItem(list, line);
      else (para ??= []).push(line);
      continue;
    }

    const lead = line.match(/^[ \t]*/)![0];
    const depth = lead.includes('\t') ? Infinity : lead.length;

    if (list && depth >= list.indent + 2) {
      extendItem(list, line);
      continue;
    }

    if (!line.trim()) {
      flushList();
      if (para) para.push(line);
      continue;
    }

    let end = i;
    while (end < lines.length && !open[end] && tableCells(lines[end])) end++;
    if (end - i >= 2) {
      flushPara();
      flushList();
      const tight = out[out.length - 1]?.kind === 'p';
      const table = buildTable(lines.slice(i, end).map((l) => tableCells(l)!));
      out.push(tight ? { ...table, tight: true } : table);
      i = end - 1;
      continue;
    }

    const marker = depth <= 3 ? line.trimStart() : null;
    if (list && marker && BARE_MARKER.test(marker)) continue;
    const bullet = marker?.match(BULLET);
    const numbered = marker?.match(NUMBERED);
    const item = bullet ?? numbered;
    if (item) {
      const ordered = Boolean(numbered);
      const text = item[item.length - 1].trim();
      if (list && list.ordered === ordered) {
        list.items.push(text);
      } else {
        flushPara();
        flushList();
        list = { ordered, start: ordered ? Number(item[1]) : 1, items: [text], indent: depth };
      }
      continue;
    }

    flushList();
    (para ??= []).push(line);
  }
  flushPara();
  flushList();
  return out;
}

export function proseBlocks(text: string): ProseBlock[] {
  return text.split(/\n\n+/).flatMap(chunkBlocks);
}
