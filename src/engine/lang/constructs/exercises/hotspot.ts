import type { Stmt, ExerciseCommon, HotspotTarget } from '../../ast';
import { CompileError } from '../../errors';
import { cNum } from '../../emit/helpers';
import type { ParserCtx } from '../../parse/ctx';
import { parseCommonLine } from './common';

export function emitHotspot(s: Extract<Stmt, { k: 'hotspot' }>) {
  if (!s.common.ask) throw new CompileError('hotspot needs an ask "..."', s.ln);
  if (s.path && s.target)
    throw new CompileError(
      'a hotspot has one target or a path: of parts to tap in order, not both',
      s.path.ln
    );
  if (s.path) {
    if (s.path.names.length < 2)
      throw new CompileError(
        `a path: needs two or more parts in order; for one part write target part ${s.path.names[0] ?? '<id>'}`,
        s.path.ln
      );
    return {
      ...rest(s),
      path: s.path.names.map((part) => ({ part })),
    };
  }
  if (!s.target)
    throw new CompileError(
      'hotspot needs a target rect/circle/part, or a path: [ids] to tap in order',
      s.ln
    );
  const t = s.target;
  if (t.kind === 'part') return { ...rest(s), target: { kind: 'part' as const, part: t.name } };
  if (t.pos.k !== 'tuple' || t.pos.items.length < 2) {
    throw new CompileError('target needs a (x, y) position', s.ln);
  }
  const x = cNum(t.pos.items[0], {}, s.ln);
  const y = cNum(t.pos.items[1], {}, s.ln);

  let target:
    | { kind: 'rect'; x: number; y: number; w: number; h: number }
    | { kind: 'circle'; x: number; y: number; r: number };
  if (t.kind === 'rect') {
    const w = t.props.get('w');
    const h = t.props.get('h');
    if (!w || w === true || !h || h === true) {
      throw new CompileError('target rect needs w: and h: props', s.ln);
    }
    target = { kind: 'rect', x, y, w: cNum(w, {}, s.ln), h: cNum(h, {}, s.ln) };
  } else {
    const r = t.props.get('r');
    if (!r || r === true) throw new CompileError('target circle needs an r: prop', s.ln);
    target = { kind: 'circle', x, y, r: cNum(r, {}, s.ln) };
  }

  return { ...rest(s), target };
}

function rest(s: Extract<Stmt, { k: 'hotspot' }>) {
  return {
    kind: 'hotspot' as const,
    prompt: s.common.ask,
    ...(s.miss && { miss: s.miss }),
    hints: s.common.hints,
    ...(s.common.explanation && { explanation: s.common.explanation }),
    ...(s.common.skill && { skill: s.common.skill }),
    ...(s.common.onwrong && {
      onwrong: {
        slide: s.common.onwrong.slide,
        ...(s.common.onwrong.retry && { retry: true }),
      },
    }),
  };
}

export function parseHotspot(p: ParserCtx, ln: number): Stmt {
  p.eat('IDENT', 'hotspot');
  p.eat('LC');
  p.skipNL();
  let target: HotspotTarget | null = null;
  let miss: string | null = null;
  let path: { names: string[]; ln: number } | null = null;
  const common: ExerciseCommon = { ask: '', hints: [] };
  while (!p.check('RC') && !p.check('EOF')) {
    if (parseCommonLine(p, common)) continue;
    if (p.at('target')) {
      p.pos++;
      if (target) throw new CompileError('hotspot can have only one target', p.peek().line);
      if (p.at('part')) {
        p.pos++;
        target = { kind: 'part', name: p.eatIdent() };
        p.endStmt();
        continue;
      }
      if (!p.at('rect') && !p.at('circle')) {
        const t = p.peek();
        throw new CompileError(
          'target needs a shape — "rect" or "circle", or "part <object id>"',
          t.line,
          t.col
        );
      }
      const kind = p.eatIdent() as 'rect' | 'circle';
      const shapePos = p.parseExpr();
      const props = p.parsePropsBlock();
      target = { kind, pos: shapePos, props };
      p.endStmt();
    } else if (p.at('path')) {
      const pln = p.peek().line;
      p.pos++;
      p.eat('COLON');
      const list = p.parseExpr();
      if (list.k !== 'list' || list.items.some((it) => it.k !== 'id' && it.k !== 'str'))
        throw new CompileError(
          'path: lists the part ids to tap in order, like path: [ra, rv, lungs]',
          pln
        );
      path = {
        names: list.items.map((it) => (it.k === 'id' ? it.name : (it as { v: string }).v)),
        ln: pln,
      };
      p.endStmt();
    } else if (p.at('miss')) {
      p.pos++;
      miss = p.eatStr();
      p.endStmt();
    } else {
      const t = p.peek();
      const what = t.type === 'IDENT' ? `"${t.raw}"` : t.type;
      throw new CompileError(
        `unexpected ${what} in hotspot — use ask/target/path/miss/hint/!`,
        t.line,
        t.col
      );
    }
  }
  p.eat('RC');
  return { k: 'hotspot', target, path, miss, common, ln };
}
