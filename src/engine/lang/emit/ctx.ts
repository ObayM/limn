import type { Expr, PropMap, Stmt } from '../ast';
import type { SceneIR, SceneObject } from '@/engine/ir/types';
import type { ExprIR, NumExpr } from '@/engine/expr';
import type { Molecule } from '@/engine/chem/smiles';
import type { Species } from '@/engine/chem/orbitals';
import type { Roles } from '@/engine/roles';
import type { Attention, CompileScope, Macros, PaneLink } from './helpers';
import type { Fns } from './fns';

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
  adds: { step: number; ids: string[]; ln: number }[];
  joins: Map<string, string[]>;
  derivedRefs: { name: string; ln: number }[];
  partLines: Map<object, number>;
  lines: WeakMap<object, number>;
  groups: Map<string, number>;
  molecules: Map<string, Molecule>;
  orbitals: Map<string, Species>;
  defs: Record<string, ExprIR>;
  tubeLinks: { obj: any; to: string; ln: number }[];
  atoms3: Map<string, [number, number, number]>;
  fns: Fns;
  zoom: { x: boolean; y: boolean };
  autoLabelId: number;
  domain: SpaceModule | undefined;
  inPart: boolean;
  repeatVars: string[];
  checkRuntime(expr: Expr, cScope: CompileScope, ln: number, extra?: string[]): void;
  lowerR(expr: Expr, cScope: CompileScope, ln: number, extra?: string[]): NumExpr;
  lowerPairR(expr: Expr, cScope: CompileScope, ln: number): [NumExpr, NumExpr];
  lowerTripleR(expr: Expr, cScope: CompileScope, ln: number): [NumExpr, NumExpr, NumExpr];
  propLowerR(props: PropMap, key: string, cScope: CompileScope, ln: number): NumExpr | undefined;
  liveText(text: string, cScope: CompileScope, ln: number): string | { parts: (string | ExprIR)[] };
  shownText(text: Expr, cScope: CompileScope, ln: number): string | { parts: (string | ExprIR)[] };
  fits(keyword: string, props: PropMap, ln: number): void;
  bindTo(name: string, what: string, ln: number): string;
  applyCommon(obj: any, props: PropMap, cScope: CompileScope, ln: number): void;
  declare(name: string, def: SceneIR['state'][string], ln: number): void;
  run(stmts: Stmt[], cScope: CompileScope): void;
  emitStmt(s: Stmt, cScope: CompileScope): void;
}

type SceneStmt = Extract<Stmt, { k: 'scene' }>;

// what a domain's scene type adds to the compiler: its own scene props, the names it reads off
// its objects at runtime, and a check over the whole scene once it is built
export interface SpaceModule {
  space: string;
  props: readonly string[];
  open(s: SceneStmt, cScope: CompileScope): Record<string, unknown>;
  zoom: string;
  close(s: SceneStmt, ctx: EmitCtx): void;
  readOff: string;
  setUp: string;
  reading: RegExp;
  readings(objects: SceneObject[]): string[];
  check(ctx: EmitCtx): void;
}
