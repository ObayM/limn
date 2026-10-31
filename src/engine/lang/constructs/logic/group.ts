import type { PropMap, Stmt } from '../../ast';
import { CompileError } from '../../errors';
import { asIR, evalId, foldIR, known } from '../../emit/helpers';
import type { CompileScope } from '../../emit/helpers';
import { leaves } from '../../emit/groups';
import type { Leaf } from '../../emit/groups';
import { frameOf, lowerObject } from '../../emit/transform';
import type { Move } from '../../emit/transform';
import type { EmitCtx } from '../../emit/ctx';
import type { ParserCtx } from '../../parse/ctx';
import { parseCallArgs } from './call';
import type { NumExpr } from '@/engine/expr';

const DECLARED: Partial<Record<Stmt['k'], string>> = {
  param: 'param',
  bool_d: 'bool',
  choice_d: 'choice',
  slider: 'slider',
  toggle: 'toggle',
  stepper: 'stepper',
  picker: 'picker',
  button: 'button',
  step: 'step',
  morph: 'morph',
};

function declaredIn(stmts: Stmt[]): { what: string; ln: number } | undefined {
  for (const s of stmts) {
    const what = DECLARED[s.k];
    if (what) return { what, ln: s.ln };
    const inner =
      s.k === 'for_s' || s.k === 'repeat_s' || s.k === 'reveal'
        ? declaredIn(s.body)
        : s.k === 'if_s'
          ? declaredIn([...s.cases.flatMap((c) => c.body), ...(s.elseBody ?? [])])
          : undefined;
    if (inner) return inner;
  }
  return undefined;
}

const outside = (what: string, ln: number) =>
  new CompileError(`a group holds objects; declare ${what} outside it`, ln);

function moveOf(props: PropMap, cScope: CompileScope, ctx: EmitCtx, ln: number): Move {
  const dim = ctx.ir.space.type === 'space3' ? 3 : 2;
  const tuple = (key: 'at' | 'origin') => {
    const v = props.get(key);
    if (v === undefined || v === true) return undefined;
    if (v.k !== 'tuple' || v.items.length !== dim)
      throw new CompileError(
        `group ${key}: takes ${dim === 3 ? '(x, y, z) in a space3 scene' : '(x, y) in a flat scene'}`,
        ln
      );
    return v.items.map((e) => ctx.lowerR(e, cScope, ln));
  };
  const m: Move = { dim, at: tuple('at'), origin: tuple('origin') };
  const scale = ctx.propLowerR(props, 'scale', cScope, ln);
  if (scale !== undefined) m.scale = scale;
  const rotate = props.get('rotate');
  if (rotate !== undefined && rotate !== true) {
    if (dim === 3) {
      if (rotate.k !== 'tuple' || rotate.items.length !== 3)
        throw new CompileError('rotate in a space3 group takes (rx, ry, rz)', ln);
      m.turn = rotate.items.map((e) => ctx.lowerR(e, cScope, ln));
    } else {
      if (rotate.k === 'tuple')
        throw new CompileError(
          'rotate in a flat group takes one angle in degrees, (rx, ry, rz) is for space3',
          ln
        );
      m.turn = [ctx.lowerR(rotate, cScope, ln)];
    }
  }
  return m;
}

const both = (op: 'and' | '*', a: NumExpr, b: NumExpr): NumExpr =>
  foldIR({ k: 'bin', op, l: asIR(a), r: asIR(b) });

export function emitGroup(
  s: Extract<Stmt, { k: 'group' }>,
  cScope: CompileScope,
  ctx: EmitCtx
): void {
  known('group', s.props, s.ln);
  ctx.fits('group', s.props, s.ln);
  const id = evalId(s.id, cScope, s.ln);
  if (ctx.groups.has(id))
    throw new CompileError(`"${id}" is already used by another object or group`, s.ln);
  const bad = declaredIn(s.body);
  if (bad) throw outside(bad.what, bad.ln);
  ctx.groups.set(id, s.ln);

  const moves = ['at', 'rotate', 'scale'].some((k) => s.props.has(k));
  const frame = moves ? frameOf(moveOf(s.props, cScope, ctx, s.ln)) : undefined;
  const alpha = ctx.propLowerR(s.props, 'alpha', cScope, s.ln);
  const show = ctx.propLowerR(s.props, 'show', cScope, s.ln);
  const context = s.props.get('context') === true;

  const start = ctx.ir.objects.length;
  const before = [
    Object.keys(ctx.ir.state).length,
    ctx.ir.controls.length,
    ctx.ir.timeline.length,
    ctx.morphs.length,
  ];
  ctx.run(s.body, cScope);
  const children: Leaf[] = ctx.ir.objects.splice(start);
  const after = [
    Object.keys(ctx.ir.state).length,
    ctx.ir.controls.length,
    ctx.ir.timeline.length,
    ctx.morphs.length,
  ];
  const changed = ['param', 'control', 'step', 'morph'].find((_, i) => after[i] !== before[i]);
  if (changed) throw outside(`a ${changed}`, s.ln);
  if (!children.length) throw new CompileError('group body has no objects', s.ln);

  const xDomain = ctx.ir.space.xDomain;
  if (frame) for (const c of children) lowerObject(frame, c, xDomain, ctx.lines, s.ln);
  for (const leaf of leaves(children)) {
    leaf.group = [id, ...(leaf.group ?? [])];
    if (alpha !== undefined)
      leaf.alpha = leaf.alpha === undefined ? alpha : both('*', leaf.alpha, alpha);
    if (show !== undefined)
      leaf.visibleIf =
        leaf.visibleIf === undefined ? asIR(show) : both('and', leaf.visibleIf, show);
    if (context) leaf.context = true;
  }
  ctx.ir.objects.push(...children);
}

export function parseGroup(p: ParserCtx, ln: number): Stmt {
  p.eat('IDENT', 'group');
  const id = p.parseId();
  let body: Stmt[];
  if (p.check('ASSIGN')) {
    p.eat('ASSIGN');
    const fn = p.eatIdent();
    body = [{ k: 'call_s', fn, args: parseCallArgs(p), ln }];
  } else body = p.parseBraceBlock();
  const props = p.parsePropsBlock();
  p.endStmt();
  return { k: 'group', id, body, props, ln };
}
