import type { Stmt } from '../../ast';
import { CompileError } from '../../errors';
import { cNum } from '../../emit/helpers';

export function emitHotspot(s: Extract<Stmt, { k: 'hotspot' }>) {
  if (!s.common.ask) throw new CompileError('hotspot needs an ask "..."', s.ln);
  if (!s.target) throw new CompileError('hotspot needs a target rect/circle', s.ln);
  const t = s.target;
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

  return {
    kind: 'hotspot' as const,
    prompt: s.common.ask,
    target,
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
