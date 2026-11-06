import type { Stmt } from '../../ast';
import { CompileError } from '../../errors';
import {
  ser,
  evalId,
  parseSnap,
  DRAG3_AXES,
  known,
  propNum,
  propPair,
  propStr,
} from '../../emit/helpers';
import type { CompileScope } from '../../emit/helpers';
import type { EmitCtx } from '../../emit/ctx';
import type { ParserCtx } from '../../parse/ctx';

export function emitPoint3(
  s: Extract<Stmt, { k: 'point3' }>,
  cScope: CompileScope,
  ctx: EmitCtx
): void {
  known('point3', s.props, s.ln);
  ctx.fits('point3', s.props, s.ln);
  const id = evalId(s.id, cScope, s.ln);
  const [x, y, z] = ctx.lowerTripleR(s.pos, cScope, s.ln);
  const obj: any = { id, type: 'point3', x, y, z };
  const r = propNum(s.props, 'r', s.ln, cScope);
  if (r != null) obj.r = r;
  if (s.props.has('open')) obj.open = true;
  if (s.props.has('guides')) obj.guides = true;
  const label = propStr(s.props, 'label', cScope);
  if (label) obj.label = ctx.liveText(label, cScope, s.ln);
  const labelOffset = propPair(s.props, 'labelOffset', s.ln, cScope);
  if (labelOffset) obj.labelOffset = labelOffset;
  const drag = s.props.get('drag');
  if (drag && drag !== true) {
    if (drag.k === 'arrow' && drag.from.k === 'call' && drag.from.fn === 'along')
      throw new CompileError(
        'along(...) drags a point on a plane. a point3 drags along x, y or z, or across xy, xz or yz',
        s.ln
      );
    if (drag.k !== 'arrow' || drag.from.k !== 'id' || !DRAG3_AXES.includes(drag.from.name))
      throw new CompileError(
        'a point3 drags along x, y or z, or across xy, xz or yz, like drag: x -> a or drag: xy -> (a, b)',
        s.ln
      );
    const axis = drag.from.name;
    const targets = drag.to.k === 'tuple' ? drag.to.items : [drag.to];
    if (targets.length !== axis.length)
      throw new CompileError(
        axis.length === 1
          ? `drag: ${axis} is one axis, so it moves one param, like drag: ${axis} -> a`
          : `drag: ${axis} is two axes, so it moves two params, like drag: ${axis} -> (a, b)`,
        s.ln
      );
    const [bind, bind2] = targets.map((t) => {
      const name = ctx.bindTo(t.k === 'id' ? t.name : ser(t, cScope, s.ln), 'drag', s.ln);
      const type = ctx.ir.state[name].type;
      if (type !== 'number')
        throw new CompileError(
          `drag moves a number, but "${name}" is a ${type === 'boolean' ? 'bool' : 'choice'}`,
          s.ln
        );
      return name;
    });
    obj.draggable = { axis, bind, ...(bind2 && { bind2 }) };
    const snap = s.props.get('snap');
    if (snap && snap !== true) obj.draggable.snap = parseSnap(snap, s.ln);
  }
  ctx.applyCommon(obj, s.props, cScope, s.ln);
  ctx.ir.objects.push(obj);
}

export function parsePoint3(p: ParserCtx, ln: number): Stmt {
  p.eat('IDENT', 'point3');
  const id = p.parseId();
  p.eat('ASSIGN');
  const pos_ = p.parseExpr();
  const props = p.parsePropsBlock();
  p.endStmt();
  return { k: 'point3', id, pos: pos_, props, ln };
}
