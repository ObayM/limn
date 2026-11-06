import type { Stmt } from '../../ast';
import { CompileError } from '../../errors';
import { isPart } from '@/engine/circuit/parts';
import { isProbe, isSource } from '@/engine/magnet/parts';
import type { CompileScope } from '../../emit/helpers';
import type { EmitCtx } from '../../emit/ctx';
import type { ParserCtx } from '../../parse/ctx';

export function emitReveal(
  s: Extract<Stmt, { k: 'reveal' }>,
  cScope: CompileScope,
  ctx: EmitCtx
): void {
  const savedObjects = ctx.ir.objects;
  ctx.ir.objects = [];
  ctx.run(s.body, cScope);
  const revealed = ctx.ir.objects;
  ctx.ir.objects = savedObjects;
  if (!revealed.length) throw new CompileError('reveal body has no objects', s.ln);
  if (revealed.some(isPart))
    throw new CompileError(
      'a circuit part cannot be revealed; give it show: with a bool and set that instead',
      s.ln
    );
  if (revealed.some(isSource) || revealed.some(isProbe))
    throw new CompileError(
      'a wire, field, magnet or probe cannot be revealed; give it show: with a bool and set that instead',
      s.ln
    );
  for (const obj of revealed) obj.phase = 'reveal';
  ctx.ir.objects.push(...revealed);
}

export function parseReveal(p: ParserCtx, ln: number): Stmt {
  p.eat('IDENT', 'reveal');
  const body = p.parseBraceBlock();
  return { k: 'reveal', body, ln };
}
