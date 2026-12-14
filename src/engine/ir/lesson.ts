import { z } from 'zod';
import { sceneSchema, paneSchema } from './schema';
import type { PaneIR, SceneIR } from './types';
import { exprIRSchema } from '@/engine/expr';
import { LESSON_DIFFICULTIES, LESSON_ICONS, LESSON_KINDS, SLIDE_BEATS } from '@/engine/lang/icons';

// the stored IR is a cache of the compiled source, never the record. anything
// older than this gets recompiled on read rather than migrated. see issue #7.
export const LESSON_IR_VERSION = 3;

export function irNeedsRecompile(ir: unknown): boolean {
  if (!ir || typeof ir !== 'object') return false;
  return (ir as { version?: unknown }).version !== LESSON_IR_VERSION;
}

const branch = z.object({ slide: z.string(), retry: z.boolean().optional() });

const workedStep = z.object({ tex: z.string(), why: z.string().optional() });
const workedSteps = z.array(workedStep.extend({ detail: z.array(workedStep).optional() }));

const showme = z.object({
  set: z.record(z.string(), z.union([z.number(), z.boolean(), z.string()])),
  duration: z.number().nonnegative().optional(),
});

const readingAt = z.record(z.string(), z.union([z.number(), z.boolean(), z.string()]));

const exerciseBase = {
  prompt: z.string(),
  hints: z.array(z.string()).default([]),
  explanation: z.string().optional(),
  skill: z.string().optional(),
  onwrong: branch.optional(),
  after: z.union([z.literal('goals'), z.number().int().positive()]).optional(),
  stuck: z.object({ steps: workedSteps, text: z.string().optional() }).optional(),
  showme: showme.optional(),
};

const quizExercise = z.object({
  kind: z.literal('quiz'),
  options: z
    .array(
      z.object({
        text: z.string(),
        why: z.string().optional(),
        onwrong: branch.optional(),
        value: z.number().optional(),
      })
    )
    .min(2),
  correct: z.number().int().nonnegative(),
  reading: exprIRSchema.optional(),
  readingAt: readingAt.optional(),
  ...exerciseBase,
});

const numericExercise = z.object({
  kind: z.literal('numeric'),
  answers: z.array(z.number()).min(1), // any listed value within tolerance is correct
  tolerance: z.number().nonnegative(),
  relTolerance: z.number().positive().optional(), // a fraction of the answer, 0.01 for 1%
  unit: z.string().optional(),
  wrong: z
    .array(
      z.object({
        value: z.number().optional(),
        valueExpr: exprIRSchema.optional(),
        expr: exprIRSchema.optional(),
        why: z.string().optional(),
        onwrong: branch.optional(),
      })
    )
    .optional(),
  vary: z.array(z.object({ name: z.string(), values: z.array(z.number()).min(1) })).optional(),
  answerExprs: z.array(exprIRSchema).optional(),
  reading: exprIRSchema.optional(),
  readingAt: readingAt.optional(),
  ...exerciseBase,
});

const nameExercise = z.object({
  kind: z.literal('name'),
  molecule: z.string(),
  view: z.enum(['full', 'condensed', 'skeletal']),
  lang: z.enum(['en', 'ar']),
  answers: z.array(z.string()).min(1),
  wrong: z
    .array(
      z.object({
        name: z.string(),
        why: z.string().optional(),
        onwrong: branch.optional(),
      })
    )
    .optional(),
  ...exerciseBase,
});

const configurationExercise = z.object({
  kind: z.literal('configuration'),
  species: z.string(),
  shells: z.array(z.string()).min(1),
  core: z.string().optional(),
  answer: z.array(z.string()).min(1),
  wrong: z
    .array(
      z.object({
        cells: z.array(z.string()),
        why: z.string().optional(),
        onwrong: branch.optional(),
      })
    )
    .optional(),
  ...exerciseBase,
});

const buildToken = z.object({
  id: z.string(),
  label: z.string(),
  kind: z.enum(['operand', 'operator']).optional(),
});

const templateSeg = z.union([z.object({ text: z.string() }), z.object({ slot: z.literal(true) })]);

const buildExercise = z.object({
  kind: z.literal('build'),
  bank: z.array(buildToken).min(1),
  answers: z.array(z.array(z.string())).min(1), // any listed sequence is accepted
  slots: z.number().int().positive(),
  template: z.array(templateSeg).optional(),
  reusable: z.boolean().optional(),
  misses: z.array(z.object({ token: z.string(), why: z.string() })).optional(),
  ...exerciseBase,
});

const hotspotTarget = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('rect'), x: z.number(), y: z.number(), w: z.number(), h: z.number() }),
  z.object({ kind: z.literal('circle'), x: z.number(), y: z.number(), r: z.number() }),
]);

const pathPart = z.object({
  part: z.string(),
  x: z.number(),
  y: z.number(),
  w: z.number(),
  h: z.number(),
});

const hotspotExercise = z.object({
  kind: z.literal('hotspot'),
  target: hotspotTarget.optional(),
  path: z.array(pathPart).min(2).optional(),
  miss: z.string().optional(),
  ...exerciseBase,
});

const sketchExercise = z.object({
  kind: z.literal('sketch'),
  mode: z.enum(['curve', 'points', 'line']),
  targets: z.array(z.tuple([z.number(), z.number()])).optional(),
  through: z.tuple([z.number(), z.number()]).optional(),
  slope: z.number().optional(),
  slopeTol: z.number().nonnegative().optional(),
  follows: exprIRSchema.optional(),
  over: z.tuple([z.number(), z.number()]).optional(),
  overlay: z.boolean().optional(),
  tol: z.number().nonnegative(),
  ...exerciseBase,
});

const matchExercise = z.object({
  kind: z.literal('match'),
  pairs: z.array(z.object({ left: z.string(), right: z.string() })).min(2),
  decoys: z.array(z.string()).optional(),
  misses: z
    .array(
      z.object({ left: z.string(), right: z.string(), why: z.string(), onwrong: branch.optional() })
    )
    .optional(),
  ...exerciseBase,
});

const orderExercise = z.object({
  kind: z.literal('order'),
  items: z.array(z.string()).min(2), // the correct sequence, in the declared order
  decoys: z.array(z.string()).optional(),
  ...exerciseBase,
});

const sortExercise = z.object({
  kind: z.literal('sort'),
  bins: z.array(z.object({ label: z.string(), items: z.array(z.string()).min(1) })).min(2),
  ...exerciseBase,
});

const tableCell = z.union([
  z.object({ value: z.number() }),
  z.object({ text: z.string() }),
  z.object({
    blank: z.literal(true),
    answerText: z.string(),
    wrong: z
      .array(z.object({ text: z.string(), why: z.string().optional(), onwrong: branch.optional() }))
      .optional(),
  }),
  z.object({
    blank: z.literal(true),
    answer: z.number(),
    wrong: z
      .array(
        z.object({ value: z.number(), why: z.string().optional(), onwrong: branch.optional() })
      )
      .optional(),
  }),
]);

const tableExercise = z.object({
  kind: z.literal('table'),
  header: z.array(z.string()).optional(),
  corner: z.string().optional(),
  rowLabels: z.array(z.string()).optional(),
  rows: z.array(z.array(tableCell)).min(1),
  bank: z.array(z.string()).optional(),
  misses: z.array(z.object({ text: z.string(), why: z.string() })).optional(),
  vector: z.enum(['tuple', 'ijk']).optional(),
  tolerance: z.number().nonnegative(),
  ...exerciseBase,
});

const movesExercise = z.object({
  kind: z.literal('moves'),
  start: z.string(),
  steps: z
    .array(
      z.object({
        result: z.string(),
        options: z
          .array(
            z.object({
              text: z.string(),
              why: z.string().optional(),
              then: z.string().optional(),
              set: z.record(z.string(), z.union([z.number(), z.boolean(), z.string()])).optional(),
            })
          )
          .min(2),
        correct: z.number().int().nonnegative(),
      })
    )
    .min(1),
  ...exerciseBase,
});

export const essayExercise = z.object({
  kind: z.literal('essay'),
  model: z.string(),
  ...exerciseBase,
});

const markSegment = z.object({ text: z.string(), unit: z.number().int().nonnegative().optional() });

const markExercise = z.object({
  kind: z.literal('mark'),
  by: z.enum(['word', 'line']),
  lines: z.array(z.array(markSegment)).min(1),
  right: z.array(z.number().int().nonnegative()).min(1),
  misses: z
    .array(
      z.object({
        units: z.array(z.number().int().nonnegative()).min(1),
        why: z.string().optional(),
        onwrong: branch.optional(),
      })
    )
    .optional(),
  ...exerciseBase,
});

const placeExercise = z.object({
  kind: z.literal('place'),
  pins: z
    .array(
      z.object({
        text: z.string(),
        x: z.number(),
        y: z.number(),
        w: z.number().nonnegative().optional(),
        h: z.number().nonnegative().optional(),
      })
    )
    .min(2)
    .max(8),
  decoys: z.array(z.string()).optional(),
  misses: z
    .array(
      z.object({
        chip: z.string(),
        pin: z.number().int().nonnegative(),
        why: z.string(),
        onwrong: branch.optional(),
      })
    )
    .optional(),
  ...exerciseBase,
});

const reachValue = z.union([z.number(), z.boolean(), z.tuple([z.number(), z.number()])]);

const reachExercise = z.object({
  kind: z.literal('reach'),
  goal: z.record(z.string(), reachValue),
  misses: z
    .array(
      z.object({
        when: z.record(z.string(), reachValue),
        why: z.string(),
        onwrong: branch.optional(),
      })
    )
    .optional(),
  ...exerciseBase,
});

const exercise = z.discriminatedUnion('kind', [
  quizExercise,
  numericExercise,
  nameExercise,
  configurationExercise,
  buildExercise,
  hotspotExercise,
  sketchExercise,
  matchExercise,
  orderExercise,
  sortExercise,
  tableExercise,
  movesExercise,
  essayExercise,
  markExercise,
  placeExercise,
  reachExercise,
]);

export const goal = z.object({
  prompt: z.string(),
  when: exprIRSchema,
  hint: z.string().optional(),
  hints: z.array(z.string()).optional(),
  showme: showme.optional(),
});

export const CALLOUT_TONES = ['definition', 'trap', 'tip', 'note', 'more'] as const;

export const block = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('prose'), text: z.string() }),
  z.object({
    kind: z.literal('callout'),
    tone: z.enum(CALLOUT_TONES),
    title: z.string().optional(),
    source: z.string().optional(),
    text: z.string(),
  }),
  z.object({
    kind: z.literal('law'),
    name: z.string(),
    tex: z.string(),
    units: z.string().optional(),
    text: z.string().optional(),
  }),
  z.object({
    kind: z.literal('worked'),
    title: z.string().optional(),
    steps: workedSteps,
    text: z.string().optional(),
  }),
  z.object({ kind: z.literal('scene'), index: z.number().int().nonnegative().optional() }),
]);

export const sceneBlockSchema = sceneSchema
  .pick({ space: true, objects: true, controls: true })
  .extend({ pane: paneSchema.optional() });

const slide = z.object({
  id: z.string(),
  title: z.string().optional(),
  beat: z.enum(SLIDE_BEATS).optional(),
  category: z.string().optional(),
  skill: z.string().optional(),
  hidden: z.boolean().optional(),
  then: z.string().optional(),
  body: z.array(block).optional(),
  scene: sceneSchema.optional(),
  pane: paneSchema.optional(),
  scenes: z.array(sceneBlockSchema).optional(),
  exercise: exercise.optional(),
  goals: z.array(goal).optional(),
  live: z.record(z.string(), exprIRSchema).optional(),
});

const term = z.object({ key: z.string(), label: z.string(), text: z.string() });

export const lessonSchema = z.object({
  version: z.literal(LESSON_IR_VERSION),
  title: z.string(),
  course: z.string().optional(),
  skills: z.array(z.string()).optional(),
  requires: z.array(z.string()).optional(),
  unit: z.string().optional(),
  difficulty: z.enum(LESSON_DIFFICULTIES).optional(),
  icon: z.enum(LESSON_ICONS).optional(),
  summary: z.string().optional(),
  kind: z.enum(LESSON_KINDS).optional(),
  terms: z.array(term).optional(),
  slides: z.array(slide).min(1),
});

export type LessonIR = z.infer<typeof lessonSchema>;
export type TermIR = z.infer<typeof term>;
export type SlideIR = z.infer<typeof slide>;
export type ExerciseIR = z.infer<typeof exercise>;
export type GoalIR = z.infer<typeof goal>;

export type SceneBlockIR = z.infer<typeof sceneBlockSchema>;

type SlideScenes = Pick<SlideIR, 'scene' | 'pane' | 'scenes'> | null | undefined;

export function sceneViews(slide: SlideScenes): { ir: SceneIR; pane?: PaneIR }[] {
  if (!slide?.scene) return [];
  const { version, state } = slide.scene;
  return [
    { ir: slide.scene, ...(slide.pane && { pane: slide.pane }) },
    ...(slide.scenes ?? []).map((b) => ({
      ir: {
        version,
        state,
        space: b.space,
        objects: b.objects,
        ...(b.controls && { controls: b.controls }),
      },
      ...(b.pane && { pane: b.pane }),
    })),
  ];
}

export function slideScenes(slide: SlideScenes): SceneIR[] {
  return sceneViews(slide).flatMap(({ ir, pane }) => [
    ir,
    ...(pane
      ? [{ version: ir.version, state: ir.state, space: pane.space, objects: pane.objects }]
      : []),
  ]);
}

export function wholeScene(slide: Pick<SlideIR, 'scene' | 'pane' | 'scenes'>): SceneIR | undefined {
  if (!slide.scene) return undefined;
  const all = slideScenes(slide);
  if (all.length === 1) return slide.scene;
  return { ...slide.scene, objects: all.flatMap((sc) => sc.objects) };
}

export type BlockIR = z.infer<typeof block>;

export function slideProse(slide: Pick<SlideIR, 'body'> | null | undefined): string {
  return (slide?.body ?? [])
    .flatMap((b) =>
      b.kind === 'scene'
        ? []
        : b.kind === 'prose'
          ? [b.text]
          : b.kind === 'law'
            ? [b.name, `$$${b.tex}$$`, b.units ?? '', b.text ?? '']
            : b.kind === 'worked'
              ? [b.title ?? '', ...workedLines(b.steps), b.text ?? '']
              : [b.title ?? '', b.text]
    )
    .filter(Boolean)
    .join('\n\n');
}

export type LawIR = Extract<BlockIR, { kind: 'law' }>;
export type WorkedIR = Extract<BlockIR, { kind: 'worked' }>;
type WorkedStepIR = WorkedIR['steps'][number];

export function workedLines(steps: WorkedStepIR[]): string[] {
  return steps.flatMap((st) => [`$${st.tex}$`, st.why ?? '', ...workedLines(st.detail ?? [])]);
}

function mapWhy<S extends { why?: string; detail?: WorkedStepIR[] }>(
  st: S,
  fn: (text: string) => string
): S {
  return {
    ...st,
    ...(st.why !== undefined && { why: fn(st.why) }),
    ...(st.detail && { detail: st.detail.map((d) => mapWhy(d, fn)) }),
  };
}

const TERM_MARK = /\]\{term:([a-z][a-z0-9_]*)\}/g;

export function withTerms<S extends Pick<SlideIR, 'body'>>(
  slide: S,
  terms: TermIR[] | undefined
): S & { terms?: TermIR[] } {
  if (!terms?.length) return slide;
  const text = slideProse(slide);
  const marked = new Set<string>();
  const re = new RegExp(TERM_MARK.source, 'g');
  for (let m = re.exec(text); m; m = re.exec(text)) marked.add(m[1]);
  const used = terms.filter((t) => marked.has(t.key));
  return used.length ? { ...slide, terms: used } : slide;
}

export function lawsOf(slides: Pick<SlideIR, 'hidden' | 'body'>[]): LawIR[] {
  const seen = new Set<string>();
  const laws: LawIR[] = [];
  for (const slide of slides) {
    if (slide.hidden) continue;
    for (const b of slide.body ?? []) {
      if (b.kind !== 'law') continue;
      const key = `${b.name}\n${b.tex}`;
      if (seen.has(key)) continue;
      seen.add(key);
      laws.push(b);
    }
  }
  return laws;
}

export function mapBodyText(
  body: BlockIR[] | undefined,
  fn: (text: string) => string
): BlockIR[] | undefined {
  return body?.map((b) => {
    if (b.kind === 'prose') return { ...b, text: fn(b.text) };
    if (b.kind === 'callout')
      return { ...b, text: fn(b.text), ...(b.title !== undefined && { title: fn(b.title) }) };
    if (b.kind === 'law')
      return {
        ...b,
        ...(b.units !== undefined && { units: fn(b.units) }),
        ...(b.text !== undefined && { text: fn(b.text) }),
      };
    if (b.kind === 'worked')
      return {
        ...b,
        ...(b.title !== undefined && { title: fn(b.title) }),
        steps: b.steps.map((st) => mapWhy(st, fn)),
        ...(b.text !== undefined && { text: fn(b.text) }),
      };
    return b;
  });
}
