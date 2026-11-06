import type { Stmt, Expr } from '../../ast';
import { CompileError } from '../../errors';
import {
  suggest,
  ser,
  evalId,
  parseSnap,
  known,
  propNum,
  propPair,
  propStr,
} from '../../emit/helpers';
import type { CompileScope } from '../../emit/helpers';
import type { EmitCtx } from '../../emit/ctx';
import type { ParserCtx } from '../../parse/ctx';

export function emitPoint(
  s: Extract<Stmt, { k: 'point' }>,
  cScope: CompileScope,
  ctx: EmitCtx
): void {
  known('point', s.props, s.ln);
  ctx.fits('point', s.props, s.ln);
  const id = evalId(s.id, cScope, s.ln);
  const obj: any = { id, type: 'point' };
  if (s.pos) {
    const [x, y] = ctx.lowerPairR(s.pos, cScope, s.ln);
    obj.x = x;
    obj.y = y;
  } else {
    obj.x = 0;
    obj.y = 0;
  }
  const r = propNum(s.props, 'r', s.ln, cScope);
  if (r != null) obj.r = r;
  if (s.props.get('open')) obj.open = true;
  if (s.props.get('trace') === true) obj.trace = true;
  const label = propStr(s.props, 'label', cScope);
  if (label) obj.label = ctx.liveText(label, cScope, s.ln);
  const labelOffset = propPair(s.props, 'labelOffset', s.ln, cScope);
  if (labelOffset) obj.labelOffset = labelOffset;
  const drag = s.props.get('drag');
  if (drag && drag !== true) {
    if (drag.k !== 'arrow') throw new CompileError('drag must be axis -> bind', s.ln);
    if (drag.from.k === 'call' && drag.from.fn === 'along') {
      if (drag.from.args.length !== 1 || drag.from.args[0].k !== 'id') {
        throw new CompileError('along(...) takes one object id', s.ln);
      }
      if (drag.to.k !== 'id') throw new CompileError('along(...) -> binds one param', s.ln);
      const ref = drag.from.args[0].name;
      const target = ctx.ir.objects.find((o: any) => o.id === ref);
      if (!target) {
        throw new CompileError(
          `along("${ref}") but no such object exists yet${suggest(
            ref,
            ctx.ir.objects.map((o: any) => o.id)
          )}`,
          s.ln
        );
      }
      if (target.type !== 'circle' && target.type !== 'line') {
        throw new CompileError(
          `along(...) needs a circle or a two-point line, but "${ref}" is a ${target.type}`,
          s.ln
        );
      }
      if (target.type === 'line' && target.x1 == null) {
        throw new CompileError(
          `along("${ref}") needs a two-point line, not one defined by through:/slope:`,
          s.ln
        );
      }
      obj.draggable = {
        bind: ctx.bindTo(drag.to.name, 'drag', s.ln),
        along: { ref },
      };
    } else {
      if (drag.from.k !== 'id' || !['x', 'y', 'xy'].includes(drag.from.name)) {
        throw new CompileError('drag axis must be x, y, or xy', s.ln);
      }
      const axis = drag.from.name;
      if (drag.to.k === 'id') {
        obj.draggable = { axis, bind: ctx.bindTo(drag.to.name, 'drag', s.ln) };
      } else if (drag.to.k === 'tuple' && drag.to.items.length === 2) {
        const bindX =
          drag.to.items[0].k === 'id' ? drag.to.items[0].name : ser(drag.to.items[0], cScope, s.ln);
        const bindY =
          drag.to.items[1].k === 'id' ? drag.to.items[1].name : ser(drag.to.items[1], cScope, s.ln);
        obj.draggable = {
          axis,
          bind: ctx.bindTo(bindX, 'drag', s.ln),
          bindY: ctx.bindTo(bindY, 'drag', s.ln),
        };
      } else {
        throw new CompileError('drag binds one param (axis -> p) or two (xy -> (px, py))', s.ln);
      }
      const snap = s.props.get('snap');
      if (snap && snap !== true) obj.draggable.snap = parseSnap(snap, s.ln);
    }
  }
  ctx.applyCommon(obj, s.props, cScope, s.ln);
  ctx.ir.objects.push(obj);
}

export function parsePoint(p: ParserCtx, ln: number): Stmt {
  p.eat('IDENT', 'point');
  const id = p.parseId();
  let pos_: Expr | null = null;
  if (p.check('ASSIGN')) {
    p.eat('ASSIGN');
    pos_ = p.parseExpr();
  }
  const props = p.parsePropsBlock();
  p.endStmt();
  return { k: 'point', id, pos: pos_, props, ln };
}
