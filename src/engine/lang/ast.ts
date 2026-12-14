import type { PART_KINDS } from '@/engine/ir/schema';
import type { CALLOUT_TONES } from '@/engine/ir/lesson';
import type { ReachCondition } from '@/engine/checks/reach';

export type PartKind = (typeof PART_KINDS)[number];
export type CalloutTone = (typeof CALLOUT_TONES)[number];
export type SpanKind = 'brace' | 'dimension' | 'slope' | 'highlight';
export type SourceKind = 'field' | 'magnet' | 'probe';

export type Expr =
  | { k: 'num'; v: number }
  | { k: 'bool'; v: boolean }
  | { k: 'str'; v: string; fstr: boolean }
  | { k: 'id'; name: string }
  | { k: 'bin'; op: string; l: Expr; r: Expr }
  | { k: 'un'; op: string; e: Expr }
  | { k: 'call'; fn: string; args: Expr[] }
  | { k: 'tuple'; items: Expr[] }
  | { k: 'list'; items: Expr[] }
  | { k: 'dict'; entries: [string, Expr][] }
  | { k: 'arrow'; from: Expr; to: Expr };

export type PropMap = Map<string, Expr | true>;

export type IfCase = { cond: Expr; body: Stmt[] };

export type Stmt =
  | { k: 'scene'; spaceType: string; props: PropMap; children: Stmt[]; ln: number }
  | { k: 'param'; name: string; init: Expr; props: PropMap; ln: number }
  | { k: 'bool_d'; name: string; init: Expr; ln: number }
  | { k: 'choice_d'; name: string; init: Expr; props: PropMap; ln: number }
  | { k: 'let'; name: string; value: Expr; ln: number }
  | { k: 'def'; name: string; params: string[]; body: Stmt[]; ln: number }
  | { k: 'for_s'; var: string; start: Expr; end: Expr; step: Expr | null; body: Stmt[]; ln: number }
  | { k: 'repeat_s'; var: string; start: Expr; count: Expr; body: Stmt[]; ln: number }
  | { k: 'if_s'; cases: IfCase[]; elseBody: Stmt[] | null; ln: number }
  | { k: 'reveal'; body: Stmt[]; ln: number }
  | { k: 'group'; id: Expr; body: Stmt[]; props: PropMap; ln: number }
  | { k: 'call_s'; fn: string; args: Expr[]; ln: number }
  | { k: 'curve'; id: Expr; expr: Expr; props: PropMap; ln: number }
  | { k: 'plot'; id: Expr; data: Expr; props: PropMap; ln: number }
  | { k: 'band'; id: Expr; props: PropMap; ln: number }
  | { k: 'bars'; id: Expr; data: { label: string; value: Expr; ln: number }[]; props: PropMap; ln: number }
  | { k: 'area'; id: Expr; expr: Expr; props: PropMap; ln: number }
  | { k: 'point'; id: Expr; pos: Expr | null; props: PropMap; ln: number }
  | { k: 'line'; id: Expr; seg: [Expr, Expr] | null; props: PropMap; ln: number }
  | { k: 'label'; id: Expr | null; at: Expr; text: Expr; props: PropMap; ln: number }
  | { k: 'rect'; id: Expr; pos: Expr; props: PropMap; ln: number }
  | { k: 'circle'; id: Expr; center: Expr; props: PropMap; ln: number }
  | { k: 'polygon'; id: Expr; pts: Expr[]; props: PropMap; ln: number }
  | { k: 'vector'; id: Expr; from: Expr; to: Expr; props: PropMap; ln: number }
  | { k: 'arc'; id: Expr; center: Expr; props: PropMap; ln: number }
  | { k: 'span'; kind: SpanKind; id: Expr; from: Expr; to: Expr; props: PropMap; ln: number }
  | { k: 'pointer'; id: Expr | null; at: Expr; text: Expr; props: PropMap; ln: number }
  | { k: 'angle'; id: Expr; pts: Expr[]; props: PropMap; ln: number }
  | { k: 'image'; id: Expr; pos: Expr; props: PropMap; ln: number }
  | { k: 'orbitals'; id: Expr; species: Expr; speciesCol: number; props: PropMap; ln: number }
  | { k: 'ptable'; id: Expr; props: PropMap; ln: number }
  | { k: 'tube'; id: Expr; pos: Expr; props: PropMap; ln: number }
  | { k: 'reaction'; id: Expr; smiles: Expr; smilesCol: number; props: PropMap; ln: number }
  | { k: 'molecule'; id: Expr; smiles: Expr; smilesCol: number; props: PropMap; ln: number }
  | {
      k: 'gas';
      id: Expr;
      kind: 'band' | 'loop';
      from?: Expr;
      to?: Expr;
      path?: Expr;
      props: PropMap;
      ln: number;
    }
  | { k: 'cut'; id: Expr; gasId: Expr; at: Expr; props: PropMap; ln: number }
  | { k: 'point3'; id: Expr; pos: Expr; props: PropMap; ln: number }
  | { k: 'segment3'; id: Expr; from: Expr; to: Expr; props: PropMap; ln: number }
  | { k: 'polygon3'; id: Expr; pts: Expr[]; props: PropMap; ln: number }
  | { k: 'plane3'; id: Expr; props: PropMap; ln: number }
  | { k: 'label3'; id: Expr | null; at: Expr; text: Expr; props: PropMap; ln: number }
  | { k: 'arc3'; id: Expr; pts: Expr[]; props: PropMap; ln: number }
  | { k: 'part'; kind: PartKind; id: Expr | null; pts: Expr[]; props: PropMap; ln: number }
  | { k: 'source'; kind: SourceKind; id: Expr; pts: Expr[]; props: PropMap; ln: number }
  | { k: 'slider'; bind: string; props: PropMap; ln: number }
  | { k: 'toggle'; bind: string; props: PropMap; ln: number }
  | { k: 'stepper'; bind: string; props: PropMap; ln: number }
  | { k: 'picker'; bind: string; props: PropMap; ln: number }
  | { k: 'button'; label: string; props: PropMap; ln: number }
  | { k: 'step'; narrate: string | null; props: PropMap; ln: number }
  | { k: 'morph'; from: string; to: string; props: PropMap; ln: number }
  | { k: 'box'; id: string; text: string | null; props: PropMap; ln: number }
  | { k: 'arrow'; ids: string[]; props: PropMap; ln: number }
  | { k: 'tspan'; id: string; from: Expr; to: Expr; props: PropMap; ln: number }
  | { k: 'event'; id: string; at: Expr; props: PropMap; ln: number }
  | { k: 'marker'; id: string; at: Expr; props: PropMap; ln: number }
  // lesson-level nodes
  | {
      k: 'lesson';
      title: string;
      props: PropMap;
      slides: SlideStmt[];
      defs: Extract<Stmt, { k: 'def' }>[];
      roles: { name: string; color: string; ln: number }[];
      terms: { key: string; label: string; text: string; ln: number }[];
      ln: number;
    }
  | { k: 'prose'; text: string; ln: number }
  | {
      k: 'callout';
      tone: CalloutTone;
      title: string | null;
      props: PropMap;
      text: string;
      ln: number;
    }
  | { k: 'law'; name: string; props: PropMap; text: string; ln: number }
  | WorkedStmt
  | { k: 'goal'; prompt: string; props: PropMap; ln: number }
  | { k: 'quiz'; options: QuizOption[]; common: ExerciseCommon; ln: number }
  | {
      k: 'numeric';
      answers: Expr[];
      tolerance: Expr | null;
      relTolerance: number | null;
      unit: string | null;
      wrong: WrongAnswer[];
      vary: { name: string; values: Expr; ln: number }[];
      common: ExerciseCommon;
      ln: number;
    }
  | {
      k: 'configuration';
      species: string;
      speciesCol: number;
      shells: string | null;
      wrong: WrongAnswer[];
      common: ExerciseCommon;
      ln: number;
    }
  | {
      k: 'name';
      molecule: string;
      smilesCol: number;
      view: string | null;
      lang: string | null;
      answer: string | null;
      accept: string[];
      wrong: WrongAnswer[];
      common: ExerciseCommon;
      ln: number;
    }
  | {
      k: 'build';
      bank: string[];
      answers: string[][];
      slots: number | null;
      template: string | null;
      reusable: boolean;
      misses: { token: string; why: string; ln: number }[];
      common: ExerciseCommon;
      ln: number;
    }
  | {
      k: 'hotspot';
      target: HotspotTarget | null;
      path: { names: string[]; ln: number } | null;
      miss: string | null;
      common: ExerciseCommon;
      ln: number;
    }
  | {
      k: 'sketch';
      mode: 'curve' | 'points' | 'line';
      near: Expr[];
      through: Expr | null;
      slope: Expr | null;
      tol: Expr | null;
      slopeTol: Expr | null;
      follows: Expr | null;
      over: Expr | null;
      overlay: boolean;
      common: ExerciseCommon;
      ln: number;
    }
  | {
      k: 'match';
      pairs: [Expr, Expr][];
      decoys: string[];
      misses: MatchMiss[];
      common: ExerciseCommon;
      ln: number;
    }
  | {
      k: 'order';
      items: string[];
      decoys: string[];
      common: ExerciseCommon;
      ln: number;
    }
  | {
      k: 'sort';
      bins: { label: string; items: string[] }[];
      common: ExerciseCommon;
      ln: number;
    }
  | {
      k: 'table';
      header: string[] | null;
      rowLabels: string[] | null;
      rows: TableCell[][];
      bank: string[] | null;
      misses: { text: string; why: string; ln: number }[];
      vector: 'tuple' | 'ijk' | null;
      tolerance: Expr | null;
      common: ExerciseCommon;
      ln: number;
    }
  | {
      k: 'moves';
      start: string | null;
      steps: { result: string; options: MoveOption[]; ln: number }[];
      common: ExerciseCommon;
      ln: number;
    }
  | {
      k: 'essay';
      model: string;
      common: ExerciseCommon;
      ln: number;
    }
  | {
      k: 'mark';
      by: { value: string; ln: number; col: number } | null;
      lines: PassageLine[];
      misses: MarkMiss[];
      common: ExerciseCommon;
      ln: number;
    }
  | {
      k: 'place';
      pins: PlacePin[];
      decoys: { text: string; ln: number }[];
      misses: PlaceMiss[];
      common: ExerciseCommon;
      ln: number;
    }
  | {
      k: 'reach';
      goal: { values: ReachCondition; ln: number } | null;
      misses: ReachMiss[];
      common: ExerciseCommon;
      ln: number;
    }
  | {
      k: 'video';
      slug: string;
      props: PropMap;
      shots: ShotStmt[];
      ln: number;
    };

export type HotspotTarget =
  | { kind: 'rect'; pos: Expr; props: PropMap }
  | { kind: 'circle'; pos: Expr; props: PropMap }
  | { kind: 'part'; name: string };

export type SlideStmt = {
  k: 'slide';
  title: string;
  props: PropMap;
  items: Stmt[];
  ln: number;
};

export type VideoItemNode =
  | { kind: 'line'; size: 'big' | 'text'; parts: string[]; ln: number }
  | { kind: 'set'; values: Record<string, number | boolean | string>; ln: number }
  | {
      kind: 'animate';
      to: Record<string, number>;
      dur?: number;
      ease?: 'linear' | 'easeIn' | 'easeOut' | 'easeInOut';
      ln: number;
    }
  | { kind: 'pause'; seconds: number; ln: number };

export type ScreenStmt = {
  k: 'screen';
  title: string;
  say?: string;
  items: VideoItemNode[];
  ln: number;
};

export type ShotStmt = {
  k: 'shot';
  title: string;
  props: PropMap;
  scene?: Stmt;
  enter?: { kind: 'zoom'; x: number; y: number; ln: number };
  screens: ScreenStmt[];
  ln: number;
};

export type Branch = { slide: string; retry: boolean };

export type WorkedStmt = {
  k: 'worked';
  title: string | null;
  steps: WorkedStep[];
  text: string;
  ln: number;
};

export type WorkedStep = {
  tex: string;
  why: string | null;
  detail: WorkedStep[] | null;
  ln: number;
};

export type MoveOption = QuizOption & {
  then?: string;
  set?: Extract<Expr, { k: 'dict' }>;
  ln: number;
};

export type QuizOption = {
  text: string;
  correct: boolean;
  why?: string;
  onwrong?: Branch;
  value?: Expr;
};

export type WrongAnswer = ({ value: Expr } | { expr: string }) & {
  why?: string;
  onwrong?: Branch;
  ln: number;
};

export type MatchMiss = { left: string; right: string; why: string; onwrong?: Branch; ln: number };

export type PassageLine = { text: string; ln: number; col: number };

export type MarkMiss = { words: string; why?: string; onwrong?: Branch; ln: number; col: number };

export type PlacePin = { text: string; at: Expr; ln: number; col: number };

export type PlaceMiss = { chip: string; pin: string; why: string; onwrong?: Branch; ln: number };

export type ReachMiss = { when: ReachCondition; why: string; onwrong?: Branch; ln: number };

export type TableCell = { expr: Expr; wrong: WrongAnswer[]; ln: number };

// shared bits every exercise can declare: prompt (ask), hint ladder, explanation
export type ExerciseCommon = {
  ask: string;
  hints: string[];
  explanation?: string;
  skill?: string;
  onwrong?: Branch;
  after?: { on: 'goals' | number; ln: number };
  expect?: { expr: Expr; ln: number };
  reading?: { expr: Expr; at?: Expr; ln: number };
  stuck?: WorkedStmt;
  showme?: { expr: Expr; ln: number };
  dur?: { expr: Expr; ln: number };
};
