import type { PropMap, Stmt, SlideStmt, ExerciseCommon } from './ast';
import type { SceneIR, PaneIR } from '@/engine/ir/types';
import { lessonSchema, slideProse, slideScenes, LESSON_IR_VERSION } from '@/engine/ir/lesson';
import type { LessonIR, BlockIR, SceneBlockIR } from '@/engine/ir/lesson';
import { videoSchema, VIDEO_IR_VERSION } from '@/engine/ir/video';
import type { VideoIR } from '@/engine/ir/video';
import { CompileError } from './errors';
import { memoryRefs } from '@/engine/runtime/memory';
import { applyRoles, isColorToken, COLOR_TOKENS, STANDARD_ROLES } from '@/engine/roles';
import type { Roles, ColorToken } from '@/engine/roles';
import { LESSON_DIFFICULTIES, LESSON_ICONS, LESSON_KINDS, SLIDE_BEATS } from './icons';
import { circuitNames } from '@/engine/circuit/parts';
import {
  Macros,
  suggest,
  asIR,
  lower,
  Attention,
  pStr,
  pBool,
  pIdOrStr,
  pEnum,
  pStrList,
  slug,
} from './emit/helpers';
import { isExercise, emitExercise } from './constructs/exercises';
import type { ExerciseOut } from './constructs/exercises';
import { emit, checkAttention } from './emit/scene';
export { emit };
import { validateGoalIds, emitGoal, exerciseShowme } from './constructs/body/goal';
import { emitStuck, emitWorkedStep } from './constructs/body/worked';
import { emitLive } from './emit/live';

// --- lesson emission --------------------------------------------------------

export function slideIdFor(props: PropMap, title: string, index: number): string {
  return pStr(props, 'id') || slug(title) || `slide-${index + 1}`;
}

function pBeat(props: PropMap, ln: number): (typeof SLIDE_BEATS)[number] | undefined {
  const v = props.get('beat');
  if (v === undefined) return undefined;
  const name = v !== true && v.k === 'id' ? v.name : v !== true && v.k === 'str' ? v.v : null;
  if (name == null || !SLIDE_BEATS.includes(name as never)) {
    throw new CompileError(
      `beat: must be one of ${SLIDE_BEATS.join(', ')}${name ? `, got "${name}"${suggest(name, SLIDE_BEATS)}` : ''}`,
      ln
    );
  }
  return name as (typeof SLIDE_BEATS)[number];
}

export const MAX_DETOUR_SLIDES = 3;

function emitScenes(
  groups: Extract<Stmt, { k: 'scene' }>[][],
  macros: Macros | undefined,
  roles: Roles
): { scene?: SceneIR; pane?: PaneIR; scenes?: SceneBlockIR[] } {
  const flat = groups.flat();
  if (!flat.length) return {};
  if (flat.length === 1) return { scene: emit(flat, macros, roles) };
  const late = flat.slice(1).find((item) => item.spaceType === 'circuit');
  if (late)
    throw new CompileError(
      flat[0].spaceType === 'circuit'
        ? 'a slide can have one circuit'
        : 'put the circuit first; the scenes after it can read its currents, not the other way round',
      late.ln
    );
  const own = flat.map((item) => emit([item], macros, roles, { stateOnly: true }).state);
  const attention: Attention[] = [];
  const emitted: SceneIR[] = [];
  let before: SceneIR['state'] = {};
  let derived: string[] | undefined;
  flat.forEach((item, i) => {
    const later = Object.fromEntries(
      own
        .slice(i + 1)
        .flatMap((st) => Object.entries(st))
        .filter(([k]) => !(k in own[i]) && !(k in before))
    );
    const sc = emit([item], macros, roles, {
      shared: { ...later, ...before },
      attention,
      derived,
    });
    if (i === 0 && sc.space.type === 'circuit') derived = circuitNames(sc.objects);
    before = { ...before, ...sc.state };
    emitted.push(sc);
  });
  checkAttention(
    attention,
    emitted.flatMap((sc) => sc.objects)
  );

  let at = 0;
  const views = groups.map((g) => {
    const pair = emitted.slice(at, at + g.length);
    at += g.length;
    return pair;
  });
  const timed = emitted.filter((sc) => sc.timeline);
  if (timed.length > 1)
    throw new CompileError(
      'only one scene on a slide can have steps; the slide plays one timeline',
      flat[emitted.indexOf(timed[1])].ln
    );
  if (timed.length && !views[0].includes(timed[0]))
    throw new CompileError(
      'steps belong on the first scene of the slide, where the timeline is shown',
      flat[emitted.indexOf(timed[0])].ln
    );
  const controlsOf = (pair: SceneIR[]) => pair.flatMap((sc) => sc.controls ?? []);
  const paneOf = (sc?: SceneIR): PaneIR | undefined =>
    sc && { space: sc.space, objects: sc.objects };

  const [first, second] = views[0];
  const controls = controlsOf(views[0]);
  const scenes = views.slice(1).map(([main, beside]): SceneBlockIR => {
    const own = controlsOf([main, ...(beside ? [beside] : [])]);
    return {
      space: main.space,
      objects: main.objects,
      ...(own.length && { controls: own }),
      ...(beside && { pane: paneOf(beside) }),
    };
  });
  return {
    scene: {
      version: first.version,
      state: before,
      space: first.space,
      objects: first.objects,
      ...(controls.length && { controls }),
      ...(timed.length && { timeline: timed[0].timeline }),
    },
    ...(second && { pane: paneOf(second) }),
    ...(scenes.length && { scenes }),
  };
}

const TERM_REF = /\[[^\]\n]+\]\{term:([^}\s]*)\}/g;
const TERM_KEY = /^[a-z][a-z0-9_]*$/;
const NO_TERMS: ReadonlySet<string> = new Set();

function emitSlide(
  s: SlideStmt,
  i: number,
  lessonMacros?: Macros,
  roles: Roles = STANDARD_ROLES,
  terms: ReadonlySet<string> = NO_TERMS
) {
  // slug() keeps [a-z0-9] only, so a non-latin title either collapses to
  // nothing (leaving a positional id that moves when slides are reordered) or
  // survives as its latin scraps, which collide. slide ids are a database key.
  if (!pStr(s.props, 'id') && /[^\x00-\x7F]/.test(s.title)) {
    throw new CompileError(
      `slide "${s.title}" needs an explicit id: because its title is not ascii, and ids are derived from the title`,
      s.ln
    );
  }
  const id = slideIdFor(s.props, s.title, i);
  const body: BlockIR[] = [];
  const sceneGroups: Extract<Stmt, { k: 'scene' }>[][] = [];
  const tinted = (text: string, ln: number) => {
    const marks = new RegExp(TERM_REF.source, 'g');
    for (let ref = marks.exec(text); ref; ref = marks.exec(text)) {
      if (!terms.has(ref[1]))
        throw new CompileError(
          `[...]{term:${ref[1]}}: this lesson declares no term "${ref[1]}"${suggest(ref[1], [...terms])}`,
          ln
        );
    }
    return applyRoles(text, roles, (name) => {
      throw new CompileError(
        `[...]{${name}}: "${name}" is not a colour role or a colour${suggest(name, [...Object.keys(roles), ...COLOR_TOKENS])}`,
        ln
      );
    });
  };
  let exercise: ExerciseOut | undefined;
  const goalItems: Extract<Stmt, { k: 'goal' }>[] = [];

  for (const item of s.items) {
    if ('common' in item && item.common.expect && item.k !== 'numeric') {
      throw new CompileError(
        `expect: only works on a numeric exercise, not ${item.k}`,
        item.common.expect.ln
      );
    }
    if ('common' in item && item.common.reading && item.k !== 'quiz' && item.k !== 'numeric') {
      throw new CompileError(
        `reading: only works on a quiz or a numeric exercise, not ${item.k}`,
        item.common.reading.ln
      );
    }
    if (item.k === 'prose') {
      const last = body[body.length - 1];
      const text = tinted(item.text, item.ln);
      if (text.trim()) {
        if (last?.kind === 'prose') last.text = `${last.text}\n\n${text}`;
        else body.push({ kind: 'prose', text });
      }
    } else if (item.k === 'callout') {
      if (!item.text.trim())
        throw new CompileError(`${item.tone} needs at least one > line inside it`, item.ln);
      if (item.title !== null && !item.title.trim())
        throw new CompileError(
          `${item.tone} has an empty title, leave the title off and the box names itself`,
          item.ln
        );
      const source = pStr(item.props, 'source');
      if (item.props.has('source') && !source)
        throw new CompileError(
          `${item.tone} source: must be a string saying where it comes from, like source: "p. 14"`,
          item.ln
        );
      if (source?.includes('${'))
        throw new CompileError(
          `${item.tone} source: is shown as plain text, so the \${...} in it would reach the student as written`,
          item.ln
        );
      body.push({
        kind: 'callout',
        tone: item.tone,
        ...(item.title !== null && { title: tinted(item.title, item.ln) }),
        ...(source && { source }),
        text: tinted(item.text, item.ln),
      });
    } else if (item.k === 'law') {
      if (!item.name.trim())
        throw new CompileError('law needs a name, like law "Ohm\'s law" { ... }', item.ln);
      const tex = pStr(item.props, 'tex');
      if (!tex?.trim())
        throw new CompileError(`law "${item.name}" needs tex: "..." holding the formula`, item.ln);
      if (tex.includes('$'))
        throw new CompileError(
          `law "${item.name}": tex: is the formula itself, so leave out the $ around it`,
          item.ln
        );
      const units = pStr(item.props, 'units');
      if (item.props.has('units') && !units?.trim())
        throw new CompileError(
          `law "${item.name}": units: must be a string, like units: "$I$ in A, $t$ in s"`,
          item.ln
        );
      body.push({
        kind: 'law',
        name: item.name,
        tex,
        ...(units && { units: tinted(units, item.ln) }),
        ...(item.text.trim() && { text: tinted(item.text, item.ln) }),
      });
    } else if (item.k === 'worked') {
      if (item.title !== null && !item.title.trim())
        throw new CompileError('worked has an empty title, leave the title off instead', item.ln);
      if (item.steps.length < 2)
        throw new CompileError(
          'worked needs at least two steps; a single line is a law or $$...$$ in prose',
          item.ln
        );
      const tint = (text: string) => tinted(text, item.ln);
      body.push({
        kind: 'worked',
        ...(item.title !== null && { title: tint(item.title) }),
        steps: item.steps.map((st) => emitWorkedStep(st, tint)),
        ...(item.text.trim() && { text: tint(item.text) }),
      });
    } else if (item.k === 'scene') {
      const group =
        body[body.length - 1]?.kind === 'scene' ? sceneGroups[sceneGroups.length - 1] : undefined;
      if (group?.length === 2)
        throw new CompileError(
          'two scenes in a row sit side by side, and a pair is the most that fits; put text between this one and the pair to stack it below',
          item.ln
        );
      if (group) group.push(item);
      else {
        body.push({ kind: 'scene', ...(sceneGroups.length && { index: sceneGroups.length - 1 }) });
        sceneGroups.push([item]);
      }
    } else if (isExercise(item)) {
      if (exercise) throw new CompileError('a slide can have at most one exercise', item.ln);
      const emitted = emitExercise(item);
      exercise =
        emitted.kind === 'essay' ? { ...emitted, model: tinted(emitted.model, item.ln) } : emitted;
    } else if (item.k === 'goal') {
      goalItems.push(item);
    }
  }

  const { scene, pane, scenes } = emitScenes(sceneGroups, lessonMacros, roles);
  const stateIds = scene ? Object.keys(scene.state ?? {}) : [];
  const allowedIds =
    scene?.space.type === 'circuit'
      ? [
          ...stateIds,
          ...circuitNames(slideScenes({ scene, pane, scenes }).flatMap((sc) => sc.objects)),
        ]
      : stateIds;
  const reading = s.items.flatMap((it) => ('common' in it && it.common.reading) || [])[0];
  const quizItem = s.items.find((it) => it.k === 'quiz') as
    | Extract<Stmt, { k: 'quiz' }>
    | undefined;
  if (exercise && reading) {
    if (scene?.space.type !== 'circuit')
      throw new CompileError(
        'reading: needs a scene circuit on the slide to read from',
        reading.ln
      );
    validateGoalIds(reading.expr, allowedIds, reading.ln);
    Object.assign(exercise, { reading: asIR(lower(reading.expr, {})) });
  } else if (quizItem?.options.some((o) => o.value)) {
    throw new CompileError(
      'value: on an option only means something next to reading:',
      quizItem.ln
    );
  }
  const tint = (t: string) => applyRoles(t, roles, () => {});
  const goals = goalItems.map((g) => {
    const goal = emitGoal(g, allowedIds, scene?.state ?? {});
    return { ...goal, prompt: tint(goal.prompt) };
  });
  if (exercise && Object.keys(roles).length) {
    const ex: any = { ...exercise, prompt: tint(exercise.prompt) };
    if (ex.explanation) ex.explanation = tint(ex.explanation);
    if (ex.kind === 'quiz')
      ex.options = ex.options.map((o: any) => ({
        ...o,
        text: tint(o.text),
        ...(o.why && { why: tint(o.why) }),
      }));
    exercise = ex;
  }

  const exerciseItem = s.items.find((it) => 'common' in it) as
    | { common: ExerciseCommon }
    | undefined;
  const after = exerciseItem?.common.after;
  if (after && exercise) {
    if (after.on === 'goals' && !goals.length)
      throw new CompileError('after: goals needs a goal on the slide', after.ln);
    if (typeof after.on === 'number') {
      const steps = scene?.timeline?.length ?? 0;
      if (!Number.isInteger(after.on) || after.on < 1 || after.on > steps)
        throw new CompileError(
          steps
            ? `after: ${after.on} is not a step; the timeline has steps 1 to ${steps}`
            : 'after: <step> needs a scene with a timeline',
          after.ln
        );
    }
  }

  const ladder = exerciseItem?.common.stuck;
  const stuck = ladder && exercise && emitStuck(ladder, exercise, (t) => tinted(t, ladder.ln));
  const showme = exerciseItem && exerciseShowme(exerciseItem.common, scene);

  if (
    scene?.space?.type === 'numberline' &&
    (exercise?.kind === 'hotspot' || exercise?.kind === 'sketch')
  ) {
    throw new CompileError(
      `a ${exercise.kind} exercise needs a plane scene; the numberline renderer can't host its input layer`,
      s.ln
    );
  }

  const vary =
    exercise?.kind === 'numeric' && 'vary' in exercise ? exercise.vary.map((v) => v.name) : [];
  const live = emitLive(body, scene, allowedIds, vary, s.ln);

  if (JSON.stringify([exercise, stuck, goals]).includes(']{drag:'))
    throw new CompileError(
      'a number in the text is dragged from the text of a slide, so take [...]{drag:...} out of the exercise or goal',
      s.ln
    );

  if (JSON.stringify([exercise, stuck, goals]).includes(']{term:'))
    throw new CompileError(
      'a glossary word only opens from the text of a slide, so take [...]{term:...} out of the exercise or goal',
      s.ln
    );

  const category = pStr(s.props, 'cat');
  const skill = pStr(s.props, 'skill');
  const hidden = pBool(s.props, 'hidden');
  const beat = pBeat(s.props, s.ln);
  const then = pStr(s.props, 'then');
  if (then && !hidden) throw new CompileError('then: only works on a hidden slide', s.ln);
  return {
    id,
    title: s.title,
    ...(beat && { beat }),
    ...(then && { then }),
    ...(category && { category }),
    ...(skill && { skill }),
    ...(hidden && { hidden }),
    ...(body.length && { body }),
    ...(scene && { scene }),
    ...(pane && { pane }),
    ...(scenes && { scenes }),
    ...(exercise && {
      exercise: {
        ...exercise,
        ...(after && { after: after.on }),
        ...(stuck && { stuck }),
        ...(showme && { showme }),
      },
    }),
    ...(goals.length && { goals }),
    ...(live && { live }),
  };
}

function refLine(source: string[], from: number, to: number, ref: { fn: string; name: string }) {
  const needles = [`${ref.fn}("${ref.name}"`, `${ref.fn}(\\"${ref.name}\\"`];
  for (let ln = from; ln <= Math.min(to, source.length); ln++) {
    if (needles.some((n) => source[ln - 1].includes(n))) return ln;
  }
  return from;
}

function validateMemory(
  slides: ReturnType<typeof emitSlide>[],
  stmts: SlideStmt[],
  source: string[]
) {
  slides.forEach((s, i) => {
    const at = (ref: { fn: string; name: string }) =>
      refLine(source, stmts[i].ln, (stmts[i + 1]?.ln ?? Infinity) - 1, ref);
    const texts = [
      slideProse(s),
      s.exercise?.prompt ?? '',
      s.exercise?.explanation ?? '',
      s.exercise?.kind === 'essay' ? s.exercise.model : '',
      ...(s.goals ?? []).map((g) => g.prompt),
    ];
    for (const ref of texts.flatMap(memoryRefs)) {
      const earlier = slides.slice(0, i);
      if (ref.fn === 'answer') {
        const from = earlier.find((e) => e.id === ref.name);
        if (!from)
          throw new CompileError(
            `answer("${ref.name}") needs a slide before this one with that id${suggest(
              ref.name,
              earlier.map((e) => e.id)
            )}`,
            at(ref)
          );
        if (from.exercise?.kind !== 'quiz' && from.exercise?.kind !== 'numeric')
          throw new CompileError(
            `answer("${ref.name}") can only show a quiz or numeric answer`,
            at(ref)
          );
      } else {
        const kept = slides.slice(0, i + 1).flatMap((e) =>
          Object.entries(e.scene?.state ?? {})
            .filter(([, d]) => d.type === 'number' && (d as { keep?: boolean }).keep)
            .map(([n]) => n)
        );
        if (!kept.includes(ref.name))
          throw new CompileError(
            `recall("${ref.name}") needs a param ${ref.name} { keep } on this slide or an earlier one${suggest(ref.name, kept)}`,
            at(ref)
          );
      }
    }
  });
}

export function exerciseBranches(
  exercise: ReturnType<typeof emitSlide>['exercise'] | LessonIR['slides'][number]['exercise']
): { slide: string; retry?: boolean }[] {
  if (!exercise) return [];
  const out = exercise.onwrong ? [exercise.onwrong] : [];
  if (exercise.kind === 'quiz')
    for (const o of exercise.options) if (o.onwrong) out.push(o.onwrong);
  if (exercise.kind === 'numeric')
    for (const w of exercise.wrong ?? []) if (w.onwrong) out.push(w.onwrong);
  if (exercise.kind === 'match')
    for (const m of exercise.misses ?? []) if (m.onwrong) out.push(m.onwrong);
  if (exercise.kind === 'table')
    for (const cell of exercise.rows.flat())
      if ('blank' in cell) for (const w of cell.wrong ?? []) if (w.onwrong) out.push(w.onwrong);
  return out;
}

// the last check on purpose, so a lesson with a real mistake hears about that first
function validateExerciseIds(slides: ReturnType<typeof emitSlide>[], stmts: SlideStmt[]) {
  slides.forEach((s, i) => {
    if (s.exercise && !pStr(stmts[i].props, 'id')) {
      throw new CompileError(
        `slide "${stmts[i].title}" needs an explicit id: because it has an exercise, and the answer, the attempts and the review card are all stored under that id`,
        stmts[i].ln
      );
    }
  });
}

function validateSlideFlow(slides: ReturnType<typeof emitSlide>[], stmts: SlideStmt[]) {
  const byId = new Map<string, ReturnType<typeof emitSlide>>();
  slides.forEach((s, i) => {
    if (byId.has(s.id))
      throw new CompileError(
        `two slides share the id "${s.id}"; ids must be unique so progress and detours can find them`,
        stmts[i].ln
      );
    byId.set(s.id, s);
  });

  slides.forEach((s, i) => {
    for (const branch of exerciseBranches(s.exercise)) {
      const ln = stmts[i].ln;
      const target = byId.get(branch.slide);
      if (!target)
        throw new CompileError(
          `onwrong: "${branch.slide}" is not a slide in this lesson${suggest(branch.slide, byId.keys())}`,
          ln
        );
      if (target.id === s.id)
        throw new CompileError(`onwrong: "${branch.slide}" points at its own slide`, ln);
      if (!target.hidden)
        throw new CompileError(
          `onwrong: "${branch.slide}" needs hidden: true, or it would also show on the main path`,
          ln
        );
      if (exerciseBranches(target.exercise).length)
        throw new CompileError(
          `onwrong: "${branch.slide}" is itself a detour; detours can't chain`,
          ln
        );
    }
  });

  slides.forEach((s, i) => {
    const seen = [s.id];
    let at = s;
    while (at.then) {
      const ln = stmts[i].ln;
      const nextSlide = byId.get(at.then);
      if (!nextSlide)
        throw new CompileError(
          `then: "${at.then}" is not a slide in this lesson${suggest(at.then, byId.keys())}`,
          ln
        );
      if (!nextSlide.hidden)
        throw new CompileError(`then: "${at.then}" needs hidden: true, it is part of a detour`, ln);
      if (seen.includes(nextSlide.id))
        throw new CompileError(`then: "${at.then}" loops back on itself`, ln);
      seen.push(nextSlide.id);
      if (seen.length > MAX_DETOUR_SLIDES)
        throw new CompileError(
          `a detour can be at most ${MAX_DETOUR_SLIDES} slides long; this one runs ${seen.join(' -> ')}`,
          ln
        );
      at = nextSlide;
    }
  });

  if (slides.every((s) => s.hidden))
    throw new CompileError('a lesson needs at least one slide that is not hidden');
}

function validateBank(slides: ReturnType<typeof emitSlide>[], stmts: SlideStmt[]) {
  slides.forEach((s, i) => {
    const ln = stmts[i].ln;
    if (s.hidden || exerciseBranches(s.exercise).length)
      throw new CompileError(
        `a bank has no detours, a wrong answer shows the worked solution in ! instead, so drop ${s.hidden ? 'hidden:' : 'onwrong:'} here`,
        ln
      );
    if (!s.exercise)
      throw new CompileError(
        'every slide in a bank is a question, so this one needs an exercise',
        ln
      );
    if (!(s.exercise.skill ?? s.skill))
      throw new CompileError(
        'a bank question needs a skill:, since mastery is what a bank is for',
        ln
      );
  });
}

function emitTerms(stmts: Extract<Stmt, { k: 'lesson' }>['terms'], roles: Roles) {
  const seen = new Set<string>();
  return stmts.map((t) => {
    if (!TERM_KEY.test(t.key))
      throw new CompileError(
        `term ${t.key}: the key is lowercase latin letters, digits and _, like term drift_velocity "..."`,
        t.ln
      );
    if (seen.has(t.key)) throw new CompileError(`term ${t.key} is declared twice`, t.ln);
    seen.add(t.key);
    if (!t.label.trim())
      throw new CompileError(
        `term ${t.key} needs the word it explains, like term ${t.key} "Drift velocity" { ... }`,
        t.ln
      );
    if (!t.text.trim())
      throw new CompileError(`term ${t.key} needs at least one > line saying what it means`, t.ln);
    if (t.text.includes('{term:'))
      throw new CompileError(
        `term ${t.key}: a meaning can't lean on another term, say it in plain words`,
        t.ln
      );
    const text = applyRoles(t.text, roles, (name) => {
      throw new CompileError(
        `[...]{${name}}: "${name}" is not a colour role or a colour${suggest(name, [...Object.keys(roles), ...COLOR_TOKENS])}`,
        t.ln
      );
    });
    return { key: t.key, label: t.label, text };
  });
}

export function emitLesson(stmts: Stmt[], source = ''): LessonIR {
  const root = stmts[0];
  if (!root || root.k !== 'lesson') throw new CompileError('expected a lesson block');

  const lessonMacros: Macros = new Map();
  for (const d of root.defs) lessonMacros.set(d.name, { params: d.params, body: d.body });

  const course = pStr(root.props, 'course');
  const skills = pStrList(root.props, 'skills');
  const requires = pStrList(root.props, 'requires');
  const unit = pStr(root.props, 'unit');
  const summary = pStr(root.props, 'summary');
  const difficulty = pEnum(root.props, 'difficulty', LESSON_DIFFICULTIES, root.ln);
  const icon = pEnum(root.props, 'icon', LESSON_ICONS, root.ln);
  const kind = pEnum(root.props, 'kind', LESSON_KINDS, root.ln);
  const roles: Roles = { ...STANDARD_ROLES };
  for (const r of root.roles) {
    if (!isColorToken(r.color))
      throw new CompileError(
        `role ${r.name} = ${r.color}: the colour must be one of ${COLOR_TOKENS.join(', ')}${suggest(r.color, COLOR_TOKENS)}`,
        r.ln
      );
    if (isColorToken(r.name))
      throw new CompileError(`role ${r.name}: that name is already a colour`, r.ln);
    if (roles[r.name]) throw new CompileError(`role ${r.name} is declared twice`, r.ln);
    roles[r.name] = r.color as ColorToken;
  }
  const terms = emitTerms(root.terms, roles);
  const termKeys = new Set(terms.map((t) => t.key));
  const slides = root.slides.map((s, i) => emitSlide(s, i, lessonMacros, roles, termKeys));
  if (kind === 'bank') validateBank(slides, root.slides);
  validateSlideFlow(slides, root.slides);
  validateMemory(slides, root.slides, source.split('\n'));
  validateExerciseIds(slides, root.slides);
  const ir = {
    version: LESSON_IR_VERSION,
    title: root.title,
    ...(course && { course }),
    ...(skills && { skills }),
    ...(requires && { requires }),
    ...(unit && { unit }),
    ...(difficulty && { difficulty }),
    ...(icon && { icon }),
    ...(summary && { summary }),
    ...(kind && { kind }),
    ...(terms.length && { terms }),
    slides,
  };

  const result = lessonSchema.safeParse(ir);
  if (!result.success) {
    const first = result.error.issues[0];
    throw new CompileError(`invalid lesson IR: ${first.path.join('.')} - ${first.message}`);
  }
  return result.data;
}

export function emitVideo(stmts: Stmt[]): VideoIR {
  const root = stmts[0];
  if (!root || root.k !== 'video') throw new CompileError('expected a video block');

  const title = pStr(root.props, 'title');
  if (!title) {
    throw new CompileError('video requires a title', root.ln);
  }

  const lang = pIdOrStr(root.props, 'lang');
  if (lang !== 'ar' && lang !== 'en') {
    throw new CompileError('video requires lang to be "ar" or "en"', root.ln);
  }

  const subject = pIdOrStr(root.props, 'subject');
  if (subject !== 'math' && subject !== 'physics') {
    throw new CompileError('video requires subject to be "math" or "physics"', root.ln);
  }

  const lesson = pStr(root.props, 'lesson');
  if (root.props.has('lesson') && lesson === undefined) {
    throw new CompileError('lesson must be a string', root.ln);
  }

  if (root.shots.length === 0) {
    throw new CompileError('video needs at least one shot', root.ln);
  }

  const shotIds = new Set<string>();
  const shots = root.shots.map((shot, shotIndex) => {
    const explicitId = pStr(shot.props, 'id');
    if (shot.props.has('id') && explicitId === undefined) {
      throw new CompileError('shot id must be a string', shot.ln);
    }
    const id = explicitId ?? `shot-${shotIndex + 1}`;
    if (shotIds.has(id)) {
      throw new CompileError(`two shots with the same id "${id}"`, shot.ln);
    }
    shotIds.add(id);

    if (shotIndex === 0 && shot.enter) {
      throw new CompileError('the first shot has nothing to zoom from', shot.enter.ln);
    }

    if (shot.screens.length === 0) {
      throw new CompileError('shot needs at least one screen', shot.ln);
    }

    let sceneIR: SceneIR | undefined = undefined;
    if (shot.scene) {
      sceneIR = emit([shot.scene]);
    }

    const screens = shot.screens.map((screen) => {
      const items = screen.items.map((item) => {
        if (item.kind === 'set') {
          if (!sceneIR) {
            throw new CompileError('set needs a scene in this shot', item.ln);
          }
          for (const [key, val] of Object.entries(item.values)) {
            if (!(key in sceneIR.state)) {
              throw new CompileError(
                `"${key}" is not declared in this shot's scene${suggest(key, Object.keys(sceneIR.state))}`,
                item.ln
              );
            }
            const stateDef = sceneIR.state[key];
            if (stateDef.type === 'number') {
              if (typeof val !== 'number') {
                throw new CompileError(`"${key}" needs a number`, item.ln);
              }
            } else if (stateDef.type === 'boolean') {
              if (typeof val !== 'boolean') {
                throw new CompileError(`"${key}" needs true or false`, item.ln);
              }
            } else if (stateDef.type === 'enum') {
              if (typeof val !== 'string' || !stateDef.options.includes(val)) {
                throw new CompileError(
                  `"${key}" must be one of ${stateDef.options.join(', ')}${typeof val === 'string' ? suggest(val, stateDef.options) : ''}`,
                  item.ln
                );
              }
            }
          }
          return { kind: 'set' as const, values: item.values };
        } else if (item.kind === 'animate') {
          if (!sceneIR) {
            throw new CompileError('animate needs a scene in this shot', item.ln);
          }
          for (const [key, val] of Object.entries(item.to)) {
            if (!(key in sceneIR.state)) {
              throw new CompileError(
                `"${key}" is not declared in this shot's scene${suggest(key, Object.keys(sceneIR.state))}`,
                item.ln
              );
            }
            const stateDef = sceneIR.state[key];
            if (stateDef.type !== 'number') {
              throw new CompileError(`"${key}" is not a number and cannot be animated`, item.ln);
            }
          }
          return {
            kind: 'animate' as const,
            to: item.to,
            dur: item.dur ?? 1000,
            ease: item.ease ?? 'easeInOut',
          };
        } else if (item.kind === 'line') {
          return {
            kind: 'line' as const,
            size: item.size,
            parts: item.parts,
          };
        }
        return { kind: 'pause' as const, seconds: item.seconds };
      });

      return {
        title: screen.title,
        ...(screen.say !== undefined && { say: screen.say }),
        items,
      };
    });

    return {
      id,
      title: shot.title,
      ...(shot.enter && { enter: { kind: 'zoom' as const, x: shot.enter.x, y: shot.enter.y } }),
      ...(sceneIR && { scene: sceneIR }),
      screens,
    };
  });

  const ir = {
    version: VIDEO_IR_VERSION,
    slug: root.slug,
    title,
    lang,
    subject,
    ...(lesson && { lesson }),
    shots,
  };

  const result = videoSchema.safeParse(ir);
  if (!result.success) {
    const first = result.error.issues[0];
    throw new CompileError(`invalid video IR: ${first.path.join('.')} - ${first.message}`);
  }
  return result.data;
}
