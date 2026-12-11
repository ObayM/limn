import type { Stmt } from '../../ast';
import { CompileError } from '../../errors';
import { asIR, known, propNum, propStr, propDict, clockRead } from '../../emit/helpers';
import type { CompileScope } from '../../emit/helpers';
import type { EmitCtx } from '../../emit/ctx';
import type { ParserCtx } from '../../parse/ctx';
import type { ExprIR } from '@/engine/expr';
import { leaves } from '../../emit/groups';

export function emitStep(
  s: Extract<Stmt, { k: 'step' }>,
  cScope: CompileScope,
  ctx: EmitCtx
): void {
  known('step', s.props, s.ln);
  const obj: any = {};
  if (s.narrate) obj.narrate = s.narrate;
  const set = propDict(s.props, 'set', s.ln);
  const animate = propDict(s.props, 'animate', s.ln);
  for (const d of [set, animate]) {
    if (d) Object.keys(d).forEach((k) => ctx.bindTo(k, 'step', s.ln));
  }
  const dur = propNum(s.props, 'dur', s.ln, cScope);
  const ease = propStr(s.props, 'ease', cScope);
  const hint = propStr(s.props, 'hint', cScope);
  const wait = s.props.get('wait');
  if (wait && wait !== true) {
    obj.wait = asIR(ctx.lowerR(wait, cScope, s.ln));
    const clock = clockRead(obj.wait, ctx.ir.state);
    if (clock)
      throw new CompileError(
        `wait: holds the step until the student does something, and "${clock}" is a clock, so time alone would pass it. wait on a param the student moves`,
        s.ln
      );
  }
  for (const key of ['indicate', 'focus', 'surround', 'add'] as const) {
    const v = s.props.get(key);
    if (v === undefined) continue;
    const ids = v !== true && v.k === 'list' ? v.items : v !== true ? [v] : [];
    const names = ids.map((e) => {
      if (e.k === 'id') return e.name;
      if (e.k === 'str') return e.v;
      throw new CompileError(`${key}: takes object ids`, s.ln);
    });
    if (!names.length) throw new CompileError(`${key}: takes object ids`, s.ln);
    ctx.attention.push({ ids: names, key, ln: s.ln });
    if (key === 'add') ctx.adds.push({ step: ctx.ir.timeline.length, ids: names, ln: s.ln });
    else obj[key] = names;
  }
  if (set) obj.set = set;
  if (animate) obj.animate = animate;
  if (dur != null) obj.duration = dur;
  if (ease) obj.ease = ease;
  if (hint) obj.hint = hint;
  ctx.ir.timeline.push(obj);
}

export function parseStep(p: ParserCtx, ln: number): Stmt {
  p.eat('IDENT', 'step');
  let narrate: string | null = null;
  if (p.check('STR') || p.check('FSTR')) narrate = p.eatStr();
  const props = p.parsePropsBlock();
  p.endStmt();
  return { k: 'step', narrate, props, ln };
}

export function showAdded(ctx: EmitCtx): void {
  const shownBy = new Map<string, string>();
  for (const { step, ids, ln } of ctx.adds) {
    const flag = `__add${step}_${ids[0]}`;
    for (const id of ids) {
      if (shownBy.has(id) || (step === 0 && ctx.adds.some((a) => a.step > 0 && a.ids.includes(id))))
        throw new CompileError(`add: "${id}" is added by two steps; add it once`, ln);
      if (step > 0) shownBy.set(id, flag);
    }
    if (step === 0) continue;
    ctx.declare(flag, { type: 'boolean', init: false }, ln);
    const st = ctx.ir.timeline[step];
    st.set = { ...st.set, [flag]: true };
  }
  if (!shownBy.size) return;
  const flagsOf = (id: string): string[] => [
    ...(shownBy.has(id) ? [shownBy.get(id)!] : []),
    ...(ctx.joins.get(id) ?? []).flatMap((end) => (shownBy.has(end) ? [shownBy.get(end)!] : [])),
  ];
  for (const o of leaves(ctx.ir.objects)) {
    const flags = [...new Set([o.id, ...(o.group ?? [])].flatMap(flagsOf))];
    if (!flags.length) continue;
    const when = flags
      .map((name): ExprIR => ({ k: 'id', name }))
      .reduce((l, r) => ({ k: 'bin', op: 'and', l, r }));
    o.visibleIf = o.visibleIf ? { k: 'bin', op: 'and', l: when, r: o.visibleIf } : when;
  }
}
