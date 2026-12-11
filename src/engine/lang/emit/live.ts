import type { Expr } from '../ast';
import type { SceneIR } from '@/engine/ir/types';
import { mapBodyText } from '@/engine/ir/lesson';
import type { BlockIR } from '@/engine/ir/lesson';
import type { ExprIR } from '@/engine/expr';
import { lex } from '../lexer';
import { parseExprTokens } from '../parse/core';
import { CompileError } from '../errors';
import { MEMORY_REF } from '@/engine/runtime/memory';
import { DRAG_MARK, LIVE_SPAN } from '@/engine/live';
import { suggest, lowerShown, isClock } from './helpers';
import { validateGoalIds } from '../constructs/body/goal';
import { expandCalls } from './fns';
import type { Fns } from './fns';

export function emitLive(
  body: BlockIR[],
  scene: SceneIR | undefined,
  allowedIds: string[],
  vary: string[],
  ln: number,
  fns: Fns = new Map()
): Record<string, ExprIR> | undefined {
  const live: Record<string, ExprIR> = {};
  const params = Object.entries(scene?.state ?? {})
    .filter(([, def]) => def.type === 'number')
    .map(([name]) => name);
  mapBodyText(body, (text) => {
    const marks = new RegExp(DRAG_MARK.source, 'g');
    for (let m = marks.exec(text); m; m = marks.exec(text)) {
      const def = scene?.state[m[1]];
      if (def?.type !== 'number')
        throw new CompileError(
          `[...]{drag:${m[1]}}: this slide has no param "${m[1]}" to drag${suggest(m[1], params)}`,
          ln
        );
      if (isClock(def))
        throw new CompileError(
          `[...]{drag:${m[1]}}: "${m[1]}" is a clock, only time moves it. drag the param its rate reads instead`,
          ln
        );
      if (def.min == null || def.max == null)
        throw new CompileError(
          `[...]{drag:${m[1]}}: param "${m[1]}" needs a range: [min, max] to be dragged across`,
          ln
        );
    }
    const bare = text.replace(new RegExp(MEMORY_REF.source, 'g'), '');
    const spans = new RegExp(LIVE_SPAN.source, 'g');
    for (let m = spans.exec(bare); m; m = spans.exec(bare)) {
      const inner = m[1].trim();
      if (vary.includes(inner) || inner in live) continue;
      if (!scene)
        throw new CompileError(
          `\${${inner}} in the text reads the slide's scene as it changes, and this slide has no scene`,
          ln
        );
      let frag: Expr;
      try {
        frag = parseExprTokens(lex(inner));
      } catch {
        throw new CompileError(`bad expression in \${${inner}}`, ln);
      }
      validateGoalIds(frag, allowedIds, ln, fns);
      live[inner] = expandCalls(lowerShown(frag, {}), fns, ln);
    }
    return text;
  });
  return Object.keys(live).length ? live : undefined;
}
