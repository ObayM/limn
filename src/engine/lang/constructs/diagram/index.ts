import type { Stmt } from '../../ast';
import type { CompileScope } from '../../emit/helpers';
import type { EmitCtx } from '../../emit/ctx';
import type { ParserCtx } from '../../parse/ctx';
import { FLOW_PROPS, emitFlow, parseFlowStmt } from './flow';
import { TIMELINE_PROPS, emitTimeline, parseTimelineStmt } from './timeline';

interface Diagram {
  props: readonly string[];
  parse(p: ParserCtx): Stmt | null;
  emit(s: Extract<Stmt, { k: 'scene' }>, cScope: CompileScope, ctx: EmitCtx): void;
}

export const DIAGRAMS: Record<string, Diagram | undefined> = {
  flow: { props: FLOW_PROPS, parse: parseFlowStmt, emit: emitFlow },
  timeline: { props: TIMELINE_PROPS, parse: parseTimelineStmt, emit: emitTimeline },
};
