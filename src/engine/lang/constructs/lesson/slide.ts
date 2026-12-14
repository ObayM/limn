import type { PropMap, Stmt, SlideStmt, ExerciseCommon } from '../../ast';
import type { SceneIR, PaneIR } from '@/engine/ir/types';
import { slideScenes } from '@/engine/ir/lesson';
import { isAutoId, isPart } from '@/engine/circuit/parts';
import type { BlockIR, SceneBlockIR } from '@/engine/ir/lesson';
import { CompileError } from '../../errors';
import { specOf } from '../../spec';
import { applyRoles, COLOR_TOKENS, STANDARD_ROLES } from '@/engine/roles';
import type { Roles } from '@/engine/roles';
import { SLIDE_BEATS } from '../../icons';
import { spaceModule } from '../../emit/space';
import { Macros, suggest, asIR, lower, Attention, pStr, pBool, slug } from '../../emit/helpers';
import { isExercise, emitExercise, exerciseParser } from '../exercises';
import { placeOnScene } from '../exercises/place';
import { reachOnScene } from '../exercises/reach';
import { movesOnScene } from '../exercises/moves';
import { partBox } from '../../emit/parts';
import type { ExerciseOut } from '../exercises';
import { emit, checkAttention } from '../../emit/scene';
import { validateGoalIds, emitGoal, emitReadingAt, exerciseShowme, parseGoal } from '../body/goal';
import { emitStuck, emitWorkedStep, parseWorked } from '../body/worked';
import { emitLive } from '../../emit/live';
import type { Fns } from '../../emit/fns';
import type { ParserCtx } from '../../parse/ctx';
import { parseScene } from '../body/scene';
import { parseCallout } from '../body/callout';
import { parseLaw } from '../body/law';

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

function emitScenes(
  groups: Extract<Stmt, { k: 'scene' }>[][],
  macros: Macros | undefined,
  roles: Roles,
  fns: Fns
): { scene?: SceneIR; pane?: PaneIR; scenes?: SceneBlockIR[] } {
  const flat = groups.flat();
  if (!flat.length) return {};
  if (flat.length === 1) return { scene: emit(flat, macros, roles, { fns }) };
  const kinds = new Set(flat.map((item) => spaceModule(item.spaceType)?.space).filter(Boolean));
  const firstOther = flat.findIndex((item) => !spaceModule(item.spaceType));
  const late =
    firstOther < 0
      ? undefined
      : flat.slice(firstOther + 1).find((item) => spaceModule(item.spaceType));
  if (kinds.size > 1)
    throw new CompileError(`a slide can have circuits or a magnet scene, not both`, flat[0].ln);
  const magnets = flat.filter((item) => spaceModule(item.spaceType)?.space === 'magnet');
  if (magnets.length > 1) throw new CompileError('a slide can have one magnet', magnets[1].ln);
  if (late) {
    const name = spaceModule(late.spaceType)?.space;
    throw new CompileError(
      name === 'circuit'
        ? 'put the circuits first; the scenes after them can read their currents, not the other way round'
        : `put the ${name} first; the scenes after it can read its fields, not the other way round`,
      late.ln
    );
  }
  const circuits = flat.filter((item) => spaceModule(item.spaceType)).length;
  const own = flat.map((item) => emit([item], macros, roles, { stateOnly: true }).state);
  const attention: Attention[] = [];
  const emitted: SceneIR[] = [];
  const partsSeen = new Map<string, number>();
  let before: SceneIR['state'] = {};
  let derived: string[] | undefined;
  flat.forEach((item, i) => {
    const later = Object.fromEntries(
      own
        .slice(i + 1)
        .flatMap((st) => Object.entries(st))
        .filter(([k]) => !(k in own[i]) && !(k in before))
    );
    const partIds = new Map<string, number>();
    const sc = emit([item], macros, roles, {
      shared: { ...later, ...before },
      attention,
      derived,
      circuits,
      partIds,
      fns,
    });
    const domain = spaceModule(sc.space.type);
    if (domain) {
      if (circuits > 1) for (const p of sc.objects.filter(isPart)) p.circuit = i;
      for (const [id, ln] of partIds) {
        const prior = partsSeen.get(id);
        if (prior !== undefined && !isAutoId(id))
          throw new CompileError(
            `part "${id}" is already used by the circuit on line ${prior}; part ids are unique across the circuits on a slide`,
            ln
          );
        partsSeen.set(id, ln);
      }
      derived = [...(derived ?? []), ...domain.readings(sc.objects)];
    }
    const defNames = Object.keys(sc.defs ?? {});
    if (defNames.length) derived = [...(derived ?? []), ...defNames];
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
  const merged = Object.assign({}, ...emitted.map((sc) => sc.defs));
  const defs = Object.keys(merged).length ? merged : undefined;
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
      ...(defs && { defs }),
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

const NO_TERMS: ReadonlySet<string> = new Set();

export function emitSlide(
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
  const declared = (text: string, ln: number) => {
    const marks = new RegExp(TERM_REF.source, 'g');
    for (let ref = marks.exec(text); ref; ref = marks.exec(text)) {
      if (!terms.has(ref[1]))
        throw new CompileError(
          `[...]{term:${ref[1]}}: this lesson declares no term "${ref[1]}"${suggest(ref[1], [...terms])}`,
          ln
        );
    }
  };
  const tinted = (text: string, ln: number) => {
    declared(text, ln);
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

  const fns: Fns = new Map();
  const { scene, pane, scenes } = emitScenes(sceneGroups, lessonMacros, roles, fns);
  if (exercise?.kind === 'hotspot' && 'path' in exercise) {
    const ln = s.items.find(isExercise)?.ln ?? s.ln;
    const objects = slideScenes({ scene, pane, scenes }).flatMap((sc) => sc.objects);
    exercise = {
      ...exercise,
      path: exercise.path.map(({ part }) => ({ part, ...pathBox(part, objects, ln) })),
    };
  }
  if (exercise?.kind === 'hotspot' && 'target' in exercise && exercise.target.kind === 'part') {
    const ln = s.items.find(isExercise)?.ln ?? s.ln;
    exercise = {
      ...exercise,
      target: partRegion(
        exercise.target.part,
        slideScenes({ scene, pane, scenes }).flatMap((sc) => sc.objects),
        ln
      ),
    };
  }
  const stateIds = scene ? Object.keys(scene.state ?? {}) : [];
  const domain = scene && spaceModule(scene.space.type);
  const allowedIds = [
    ...stateIds,
    ...Object.keys(scene?.defs ?? {}),
    ...(domain?.readings(slideScenes({ scene, pane, scenes }).flatMap((sc) => sc.objects)) ?? []),
  ];
  const reading = s.items.flatMap((it) => ('common' in it && it.common.reading) || [])[0];
  const quizItem = s.items.find((it) => it.k === 'quiz') as
    | Extract<Stmt, { k: 'quiz' }>
    | undefined;
  if (exercise && reading) {
    if (!domain)
      throw new CompileError(
        'reading: needs a scene circuit on the slide to read from',
        reading.ln
      );
    validateGoalIds(reading.expr, allowedIds, reading.ln);
    Object.assign(exercise, { reading: asIR(lower(reading.expr, {})) });
    if (reading.at) {
      const readingAt = emitReadingAt(reading.at, scene?.state ?? {}, reading.ln);
      if (Object.keys(readingAt).length) Object.assign(exercise, { readingAt });
    }
  } else if (quizItem?.options.some((o) => o.value)) {
    throw new CompileError(
      'value: on an option only means something next to reading:',
      quizItem.ln
    );
  }
  const tint = (t: string) => applyRoles(t, roles, () => {});
  const goals = goalItems.map((g) => {
    const goal = emitGoal(g, allowedIds, scene?.state ?? {}, fns);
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

  const hosts = exercise && specOf(exercise.kind).spaces;
  if (exercise && scene && hosts && !hosts.includes(scene.space.type)) {
    throw new CompileError(
      `a ${exercise.kind} exercise needs a plane scene; the ${scene.space.type} renderer can't host its input layer`,
      s.ln
    );
  }
  if (exercise?.kind === 'place')
    exercise = placeOnScene(exercise, scene, s.items.find(isExercise)?.ln ?? s.ln);
  const reachItem = s.items.find((it) => it.k === 'reach');
  if (reachItem?.k === 'reach') reachOnScene(reachItem, scene);
  const movesItem = s.items.find((it) => it.k === 'moves');
  if (exercise?.kind === 'moves' && movesItem?.k === 'moves')
    exercise = movesOnScene(exercise, movesItem, scene);

  const vary =
    exercise?.kind === 'numeric' && 'vary' in exercise ? exercise.vary.map((v) => v.name) : [];
  const live = emitLive(body, scene, allowedIds, vary, s.ln, fns);

  if (JSON.stringify([exercise, stuck, goals]).includes(']{drag:'))
    throw new CompileError(
      'a number in the text is dragged from the text of a slide, so take [...]{drag:...} out of the exercise or goal',
      s.ln
    );

  if (exercise) declared(exercise.prompt, s.ln);
  if (JSON.stringify([exercise && { ...exercise, prompt: '' }, stuck, goals]).includes(']{term:'))
    throw new CompileError(
      'a glossary word opens from the text of a slide or from the question of an exercise, so take [...]{term:...} out of the rest of the exercise or the goal',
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

export const SLIDE_PROPS = new Set(['cat', 'id', 'skill', 'hidden', 'beat', 'then']);

export const CALLOUTS = new Set(['definition', 'trap', 'tip', 'note', 'more']);

export function parseSlide(p: ParserCtx, ln: number): SlideStmt {
  p.eat('IDENT', 'slide');
  const title = p.eatStr();
  p.eat('LC');
  p.skipNL();
  const props: PropMap = new Map();
  const items: Stmt[] = [];
  while (!p.check('RC') && !p.check('EOF')) {
    p.skipNL();
    if (p.check('RC') || p.check('EOF')) break;
    if (p.check('PROSE')) {
      items.push(parseProse(p));
    } else if (p.at('scene')) {
      items.push(parseScene(p, p.peek().line));
      p.skipNL();
    } else if (CALLOUTS.has(p.peek().raw) && p.check('IDENT')) {
      items.push(parseCallout(p, p.peek().line));
    } else if (p.at('law')) {
      items.push(parseLaw(p, p.peek().line));
    } else if (p.at('worked')) {
      items.push(parseWorked(p, p.peek().line));
    } else if (p.at('goal')) {
      items.push(parseGoal(p, p.peek().line));
    } else if (p.check('IDENT') && exerciseParser(p.peek().raw)) {
      items.push(exerciseParser(p.peek().raw)!(p, p.peek().line));
    } else if (p.check('IDENT') && SLIDE_PROPS.has(p.peek().raw)) {
      const key = p.eatIdent();
      p.eat('COLON');
      props.set(key, p.parseExpr());
      p.endStmt();
    } else {
      const t = p.peek();
      const what = t.type === 'IDENT' ? `"${t.raw}"` : t.type;
      throw new CompileError(`unexpected ${what} in slide`, t.line, t.col);
    }
  }
  p.eat('RC');
  return { k: 'slide', title, props, items, ln };
}

export function parseProse(p: ParserCtx): Stmt {
  const ln = p.peek().line;
  const parts: string[] = [];
  while (p.check('PROSE')) {
    parts.push(p.peek().raw);
    p.pos++;
    p.skipNL();
  }
  return { k: 'prose', text: parts.join('\n'), ln };
}

function pathBox(
  part: string,
  objects: { id: string; type: string; group?: string[]; [k: string]: unknown }[],
  ln: number
) {
  const box = partBox(part, objects);
  if (box) return box;
  const ids = [
    ...new Set(objects.filter((o) => o.type === 'rect').flatMap((o) => [o.id, ...(o.group ?? [])])),
  ];
  throw new CompileError(
    objects.length
      ? `path: no part "${part}" on this slide's scene to tap (a flow box, a rect, or a ptable cell)${suggest(part, ids)}`
      : "path: taps parts of the slide's scene, and this slide has none. Send the scene with the hotspot",
    ln
  );
}

function partRegion(
  part: string,
  objects: { id: string; type: string; group?: string[]; [k: string]: unknown }[],
  ln: number
) {
  const box = partBox(part, objects);
  if (!box)
    throw new CompileError(
      `hotspot target part "${part}": no rectangle of that name on this slide's scene (a ptable cell, row, column or block, or a rect)`,
      ln
    );
  return { kind: 'rect' as const, ...box };
}
