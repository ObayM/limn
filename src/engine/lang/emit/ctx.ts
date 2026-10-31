import type { Expr, PropMap, Stmt } from '../ast';
import type { SceneIR } from '@/engine/ir/types';
import type { ExprIR, NumExpr } from '@/engine/expr';
import type { Roles } from '@/engine/roles';
import type { Attention, CompileScope, Macros, PaneLink } from './helpers';

export interface EmitCtx {
  ir: any;
  roles: Roles;
  link: PaneLink;
  shared: string[];
  macros: Macros;
  morphs: { from: string; to: string; by: ExprIR; ln: number }[];
  cuts: {
    id: string;
    gas: string;
    x: number;
    show?: ExprIR | undefined;
    count?: ExprIR | undefined;
    ln: number;
  }[];
  attention: Attention[];
  derivedRefs: { name: string; ln: number }[];
  partLines: Map<object, number>;
  autoLabelId: number;
  circuit: boolean;
  inPart: boolean;
  repeatVars: string[];
  checkRuntime(expr: Expr, cScope: CompileScope, ln: number, extra?: string[]): void;
  lowerR(expr: Expr, cScope: CompileScope, ln: number, extra?: string[]): NumExpr;
  lowerPairR(expr: Expr, cScope: CompileScope, ln: number): [NumExpr, NumExpr];
  lowerTripleR(expr: Expr, cScope: CompileScope, ln: number): [NumExpr, NumExpr, NumExpr];
  propLowerR(props: PropMap, key: string, cScope: CompileScope, ln: number): NumExpr | undefined;
  liveText(text: string, cScope: CompileScope, ln: number): string | { parts: (string | ExprIR)[] };
  shownText(text: Expr, cScope: CompileScope, ln: number): string | { parts: (string | ExprIR)[] };
  flatOnly(what: string, ln: number): void;
  bindTo(name: string, what: string, ln: number): string;
  applyCommon(obj: any, props: PropMap, cScope: CompileScope, ln: number): void;
  declare(name: string, def: SceneIR['state'][string], ln: number): void;
  emitPart(s: Extract<Stmt, { k: 'part' }>, cScope: CompileScope, text: unknown): void;
  run(stmts: Stmt[], cScope: CompileScope): void;
  emitStmt(s: Stmt, cScope: CompileScope): void;
}
