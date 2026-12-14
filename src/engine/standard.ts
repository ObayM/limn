import {
  slideProse,
  slideScenes,
  workedLines,
  type LessonIR,
  type SlideIR,
} from '@/engine/ir/lesson';
import type { SceneIR } from '@/engine/ir/types';
import type { ExprIR } from '@/engine/expr';
import { evalExpr, evalText } from '@/engine/expr';
import type { Finding } from './verify';
import { domainOf } from '@/engine/domains';
import { withDefs } from '@/engine/runtime/defs';
import { parseNumber, withinTolerance } from '@/engine/checks/number';
import { splitRelation } from '@/engine/worked';
import {
  balanceReport,
  describeImbalance,
  isReaction,
  parseEquation,
  reactionSpans,
} from '@/engine/chem/equation';

export const BANNED_PHRASES = [
  'note that',
  'clearly',
  'obviously',
  'trivially',
  'it can be shown',
  'recall that',
  'emphatically',
  'in this lesson we will',
];

type Scope = Record<string, number | boolean | string>;

const warn = (slideId: string, code: string, message: string): Finding => ({
  slideId,
  code,
  message,
  severity: 'warning',
});

function initialScope(scene: SceneIR | undefined): Scope {
  const scope: Scope = {};
  for (const [name, v] of Object.entries(scene?.state ?? {})) scope[name] = v.init;
  return scope;
}

function withReadings(slide: SlideIR, scope: Scope): Scope {
  const named = withDefs(slide.scene?.defs, scope);
  const domain = domainOf(slide.scene?.space.type);
  if (!domain) return named;
  const objects = slideScenes(slide).flatMap((sc) => sc.objects);
  return { ...named, ...domain.scope(objects, scope, slide.scene!.space) };
}

function isInteractive(scene: SceneIR | undefined): boolean {
  if (!scene) return false;
  if (scene.controls?.length) return true;
  return (scene.objects ?? []).some(
    (o) =>
      ((o.type === 'point' || o.type === 'point3') && Boolean(o.draggable)) ||
      (o.type === 'part' && Boolean(o.bind))
  );
}

function labelTexts(scene: SceneIR | undefined): string[] {
  if (!scene) return [];
  const scope = initialScope(scene);
  const out: string[] = [];
  for (const o of scene.objects ?? []) {
    if ((o.type !== 'label' && o.type !== 'label3') || o.phase === 'reveal') continue;
    try {
      out.push(typeof o.text === 'string' ? o.text : evalText(o.text, scope as never));
    } catch {
      continue;
    }
  }
  return out;
}

function studentText(slide: SlideIR): string[] {
  const ex = slide.exercise;
  const out = [slide.title ?? '', slideProse(slide)];
  for (const g of slide.goals ?? []) out.push(g.prompt, g.hint ?? '', ...(g.hints ?? []));
  if (ex) {
    out.push(ex.prompt, ex.explanation ?? '', ...ex.hints);
    if (ex.kind === 'quiz') for (const o of ex.options) out.push(o.text, o.why ?? '');
    if (ex.kind === 'hotspot') out.push(ex.miss ?? '');
    if (ex.kind === 'essay') out.push(ex.model);
    if (ex.kind === 'mark')
      out.push(
        ...ex.lines.map((l) => l.map((seg) => seg.text).join('')),
        ...(ex.misses ?? []).map((m) => m.why ?? '')
      );
    if (ex.kind === 'table')
      out.push(
        ...ex.rows.flat().flatMap((c) => ('text' in c ? [c.text] : [])),
        ...(ex.bank ?? []),
        ...(ex.misses ?? []).map((m) => m.why),
        ...ex.rows
          .flat()
          .flatMap((c) => ('blank' in c ? (c.wrong ?? []).map((w) => w.why ?? '') : []))
      );
    if (ex.kind === 'place')
      out.push(
        ...ex.pins.map((p) => p.text),
        ...(ex.decoys ?? []),
        ...(ex.misses ?? []).map((m) => m.why)
      );
    if (ex.kind === 'reach') out.push(...(ex.misses ?? []).map((m) => m.why));
    if (ex.stuck) out.push(...workedLines(ex.stuck.steps), ex.stuck.text ?? '');
  }
  out.push(...slideScenes(slide).flatMap(labelTexts));
  return out.filter(Boolean);
}

function standaloneNumbers(text: string): number[] {
  const stripped = text.replace(/[\^_]\{[^}]*\}|[\^_]-?\d+(\.\d+)?/g, ' ');
  const out: number[] = [];
  for (const m of stripped.matchAll(/(?<![\w.])-?\d+(?:\.\d+)?(?![\w.])/g)) out.push(Number(m[0]));
  return out;
}

const UNIT_AFTER =
  /^(?:\s|\\[,;:! ]|~)*((?:\\(?:Omega|mu)(?![A-Za-z])|\\(?:text|mathrm|textrm)\{[^}]*\}|[A-Za-zΩµμ°%])+)/;

const normUnit = (unit: string) =>
  unit
    .replace(/\\(?:text|mathrm|textrm)\{([^}]*)\}/g, '$1')
    .replace(/\\Omega(?![A-Za-z])|\u2126/g, 'Ω')
    .replace(/\\mu(?![A-Za-z])|μ/g, 'µ')
    .replace(/\\cdot(?![A-Za-z])/g, '·')
    .replace(/\\[,;:! ]|[~\s{}$]/g, '');

function numbersWithUnit(text: string): { n: number; unit: string }[] {
  const stripped = text.replace(/[\^_]\{[^}]*\}|[\^_]-?\d+(\.\d+)?/g, ' ');
  return [...stripped.matchAll(/(?<![\w.])-?\d+(?:\.\d+)?(?![\w.])/g)].map((m) => ({
    n: Number(m[0]),
    unit: normUnit(UNIT_AFTER.exec(stripped.slice(m.index + m[0].length))?.[1] ?? ''),
  }));
}

function checkGoals(slide: SlideIR, out: Finding[]) {
  if (!slide.goals?.length) return;
  const scope = initialScope(slide.scene);
  const state = slide.scene?.state ?? {};
  const snapped = new Set(
    slideScenes(slide)
      .flatMap((sc) => sc.objects)
      .flatMap((o) => {
        const d = (
          o as { draggable?: { bind: string; bindY?: string; bind2?: string; snap?: unknown } }
        ).draggable;
        return d?.snap != null
          ? [d.bind, d.bindY, d.bind2].filter((b): b is string => Boolean(b))
          : [];
      })
  );

  slide.goals.forEach((g, i) => {
    let met = false;
    try {
      met = Boolean(evalExpr(g.when as ExprIR, withReadings(slide, scope) as never));
    } catch {
      met = false;
    }
    if (met) {
      out.push({
        slideId: slide.id,
        code: 'V_GOAL_MET_AT_LOAD',
        severity: 'error',
        message: `goal ${i + 1} ("${g.prompt}") is already true with the scene's starting values, so Continue opens before the student touches anything`,
      });
    }

    if (g.showme) {
      let lands = false;
      try {
        lands = Boolean(
          evalExpr(g.when as ExprIR, withReadings(slide, { ...scope, ...g.showme.set }) as never)
        );
      } catch {
        lands = false;
      }
      if (!lands) {
        out.push({
          slideId: slide.id,
          code: 'V_SHOWME_MISSES',
          severity: 'error',
          message: `goal ${i + 1}'s showme: leaves the goal unmet, so Show me would play and still leave Continue locked`,
        });
      }
    }

    for (const name of floatEquals(g.when as ExprIR)) {
      const def = state[name];
      if (def?.type !== 'number' || def.step != null || snapped.has(name)) continue;
      out.push(
        warn(
          slide.id,
          'V_GOAL_FLOAT_EQ',
          `goal ${i + 1} tests "${name}" with ==, but "${name}" has no step, so a slider or drag almost never lands on it exactly. Give it a step: or compare with < and >`
        )
      );
    }
  });
}

function floatEquals(e: ExprIR | undefined): string[] {
  if (!e || typeof e !== 'object') return [];
  if (e.k === 'bin') {
    const here =
      e.op === '=='
        ? [e.l, e.r].filter((s): s is { k: 'id'; name: string } => s.k === 'id').map((s) => s.name)
        : [];
    return [...here, ...floatEquals(e.l), ...floatEquals(e.r)];
  }
  if (e.k === 'un') return floatEquals(e.e);
  if (e.k === 'call') return e.args.flatMap(floatEquals);
  return [];
}

function checkTask(slide: SlideIR, out: Finding[]) {
  if (slide.exercise || slide.goals?.length) return;
  if (slideScenes(slide).some(isInteractive)) {
    out.push(
      warn(
        slide.id,
        'V_SCENE_NO_TASK',
        'the scene has something to drag or slide but nothing to find: add a goal or a question that needs it'
      )
    );
  } else if (!slide.hidden) {
    out.push(
      warn(
        slide.id,
        'V_SLIDE_NO_ACTION',
        'nothing to do on this slide, so a student can click Continue without reading it'
      )
    );
  }
}

function checkAnswerOnScreen(slide: SlideIR, out: Finding[]) {
  const ex = slide.exercise;
  if (ex?.kind !== 'numeric') return;
  const answers = ex.answers;
  const hit = (n: number) => answers.some((a) => withinTolerance(n, a, ex));
  const want = ex.unit ? normUnit(ex.unit) : '';
  const givesAnswer = ({ n, unit }: { n: number; unit: string }) =>
    hit(n) && (!want || !unit || unit === want);

  for (const text of slideScenes(slide).flatMap(labelTexts)) {
    if (numbersWithUnit(text).some(givesAnswer)) {
      out.push(
        warn(
          slide.id,
          'V_ANSWER_ON_SCREEN',
          `a label reads "${text}" when the slide loads, which already shows the answer`
        )
      );
      return;
    }
  }
  const meaningful = answers.filter((a) => Math.abs(a) > 1);
  if (!meaningful.length) return;
  const inProse = [slideProse(slide), ex.prompt].flatMap(standaloneNumbers);
  const shown = meaningful.find((a) => inProse.some((n) => withinTolerance(n, a, ex)));
  if (shown !== undefined) {
    out.push(
      warn(
        slide.id,
        'V_ANSWER_ON_SCREEN',
        `the answer ${shown} is already written in the slide's text`
      )
    );
  }
}

type Exercise = NonNullable<SlideIR['exercise']>;
type LadderStep = NonNullable<Exercise['stuck']>['steps'][number];

const TEX_NOISE = /\\(?:displaystyle|left|right|textcolor\{[a-z]+\}|[,;:! ])|\s+/g;

const texForm = (tex: string) =>
  tex
    .replace(/\\[dt]frac/g, '\\frac')
    .replace(/\\(?:times|cdot)(?![A-Za-z])/g, '×')
    .replace(TEX_NOISE, '')
    .replace(/\\frac\{(-?[\d.]+)\}\{([\d.]+)\}/g, '$1/$2')
    .replace(/[{}]/g, '')
    .replace(/[.,،]+$/, '');

const UNIT_TAIL = /(?:\\(?:Omega|mu|text|mathrm)[A-Za-zΩµ/^0-9]*|\^\\circ|°)+$/;

const numberOf = (side: string) => parseNumber(texForm(side).replace(UNIT_TAIL, ''));

function sidesOf(tex: string): string[] {
  let r = splitRelation(tex);
  if (!r) return [tex];
  const out: string[] = [];
  while (r) {
    const next = splitRelation(r.rhs);
    out.push(next ? next.lhs : r.rhs);
    r = next;
  }
  return out;
}

const mathIn = (text: string | undefined) =>
  [...(text ?? '').matchAll(/\$\$([^$]+)\$\$|\$([^$]+)\$/g)].map((m) => m[1] ?? m[2]);

const stepTex = (st: LadderStep): string[] => [
  st.tex,
  ...mathIn(st.why),
  ...(st.detail ?? []).flatMap((d) => [d.tex, ...mathIn(d.why)]),
];

const ownTex = (st: LadderStep): string[] => [st.tex, ...(st.detail ?? []).map((d) => d.tex)];

function tailsOf(tex: string): string[] {
  const out = [tex];
  for (let r = splitRelation(tex); r; r = splitRelation(r.rhs)) out.push(r.rhs);
  return out;
}

function hasTopLevelSum(tex: string): boolean {
  let depth = 0;
  for (let i = 0; i < tex.length; i++) {
    const c = tex[i];
    if ('({['.includes(c)) depth++;
    else if (')}]'.includes(c)) depth--;
    else if (depth === 0 && i > 0 && (c === '+' || c === '-')) return true;
  }
  return false;
}

function answerSide(ex: Exercise): ((tex: string) => boolean) | null {
  if (ex.kind === 'numeric')
    return (tex) =>
      sidesOf(tex).some((side) => ex.answers.some((a) => withinTolerance(numberOf(side), a, ex)));
  if (ex.kind !== 'quiz') return null;
  const only = /^\$([^$]+)\$$/.exec(ex.options[ex.correct].text.trim());
  if (!only) return null;
  const relation = splitRelation(only[1]);
  if (relation && hasTopLevelSum(relation.lhs)) {
    const whole = texForm(only[1]);
    return (tex) => tailsOf(tex).some((t) => texForm(t) === whole);
  }
  const want = texForm(sidesOf(only[1]).at(-1)!);
  const n = parseNumber(want.replace(UNIT_TAIL, ''));
  return (tex) => sidesOf(tex).some((side) => texForm(side) === want || numberOf(side) === n);
}

function checkLadder(slide: SlideIR, out: Finding[]) {
  const ex = slide.exercise;
  const hit = ex?.stuck && answerSide(ex);
  if (!ex?.stuck || !hit) return;
  const shows = (texs: string[]) => texs.some(hit);
  const steps = ex.stuck.steps;
  if (!shows([...stepTex(steps[steps.length - 1]), ...mathIn(ex.stuck.text)]))
    out.push(
      warn(
        slide.id,
        'V_STUCK_NO_ANSWER',
        'the last step of the worked ladder never lands on the answer, so a student who climbs all of it is still short. end it on the answer'
      )
    );
  if (shows(mathIn(ex.prompt))) return;
  const early = steps.slice(0, -1).findIndex((st) => shows(ownTex(st)));
  if (early >= 0)
    out.push(
      warn(
        slide.id,
        'V_STUCK_LEAKS_EARLY',
        `step ${early + 1} of the worked ladder already gives the answer away, so the steps after it help nobody. keep the answer for the last step`
      )
    );
}

function checkVoice(slide: SlideIR, out: Finding[]) {
  const text = studentText(slide);
  if (text.some((t) => t.includes('—'))) {
    out.push(
      warn(
        slide.id,
        'V_EM_DASH',
        'student-facing text uses an em dash; use a comma, colon or full stop'
      )
    );
  }
  const lower = text.join('\n').toLowerCase();
  const found = BANNED_PHRASES.filter((p) => new RegExp(`\\b${p}\\b`).test(lower));
  if (found.length) {
    out.push(
      warn(
        slide.id,
        'V_BANNED_PHRASE',
        `uses ${found.map((p) => `"${p}"`).join(', ')}, which claims something instead of showing it`
      )
    );
  }
}

function checkBeats(lesson: LessonIR, out: Finding[]) {
  const main = lesson.slides.filter((s) => !s.hidden);
  if (!main.some((s) => s.beat)) return;
  const first = main[0].id;
  const beats = main.map((s) => s.beat);
  if (!beats.includes('trap'))
    out.push(
      warn(first, 'V_BEAT_NO_TRAP', 'no trap beat: the main misconception never gets walked into')
    );
  if (!beats.includes('transfer'))
    out.push(
      warn(first, 'V_BEAT_NO_TRANSFER', 'no transfer beat: the idea is never used somewhere new')
    );
  const name = beats.indexOf('name');
  const explore = beats.indexOf('explore');
  if (name >= 0 && (explore < 0 || name < explore)) {
    out.push(
      warn(
        main[name].id,
        'V_BEAT_NAME_FIRST',
        'the symbols get named before the student has explored the idea they name'
      )
    );
  }
}

function checkRequires(lesson: LessonIR, out: Finding[]) {
  const requires = lesson.requires ?? [];
  const checks = lesson.slides.filter((s) => s.beat === 'check' && !s.hidden);
  const tested = new Set<string>();
  for (const s of checks) {
    const skill = s.exercise?.skill ?? s.skill;
    if (skill) tested.add(skill);
    if (!skill || !requires.includes(skill))
      out.push(
        warn(
          s.id,
          'V_CHECK_NOT_REQUIRED',
          skill
            ? `this check tests "${skill}", which isn't in the lesson's requires:, so it can never be skipped for a student who has it`
            : 'this check has no skill:, so it can never be skipped for a student who already has the prerequisite'
        )
      );
  }
  const first = lesson.slides.find((s) => !s.hidden)?.id ?? '';
  for (const skill of requires) {
    if (!tested.has(skill))
      out.push(
        warn(
          first,
          'V_REQUIRES_UNCHECKED',
          `requires "${skill}" but no check beat tests it, so a student without it gets no warm up and no bridge`
        )
      );
  }
}

const ORDINALS = ['first', 'second', 'third', 'fourth', 'fifth'];

function checkAlt(slide: SlideIR, out: Finding[]) {
  if (slide.hidden) return;
  slideScenes(slide).forEach((scene, i) => {
    if (scene.space.alt) return;
    out.push(
      warn(
        slide.id,
        'V_SCENE_NO_ALT',
        `the ${i ? `${ORDINALS[i] ?? `${i + 1}th`} ` : ''}scene has no alt: description, so a screen reader gets nothing. Say what the picture shows and what the student can change`
      )
    );
  });
}

function checkFills(slide: SlideIR, out: Finding[]) {
  const lines = (slide.body ?? [])
    .flatMap((b) => ('text' in b && b.text ? b.text.split('\n') : []))
    .map((line) => line.trim());
  if (lines.some((line) => line.startsWith('${')))
    out.push(
      warn(
        slide.id,
        'V_FILL_LINE_START',
        'a line starts with ${...}. it is filled in before lists are read, so a value like 3 followed by a dot turns the line into a numbered list. put a word before it'
      )
    );
  if (lines.some((line) => line.startsWith('|') && line.includes('${')))
    out.push(
      warn(
        slide.id,
        'V_FILL_IN_TABLE',
        'a table row holds ${...}. it is filled in before the table is read, so a value with a | in it adds a column. move it out of the table'
      )
    );
}

function equationTexts(slide: SlideIR): string[] {
  const out: string[] = [];
  for (const b of slide.body ?? []) {
    if (b.kind === 'prose') out.push(b.text);
    else if (b.kind === 'callout') out.push(b.title ?? '', b.text);
    else if (b.kind === 'law') out.push(`$$${b.tex}$$`, b.text ?? '');
    else if (b.kind === 'worked') out.push(b.title ?? '', ...workedLines(b.steps), b.text ?? '');
  }
  for (const g of slide.goals ?? []) out.push(g.prompt, g.hint ?? '', ...(g.hints ?? []));
  const ex = slide.exercise;
  if (ex) {
    out.push(ex.prompt, ex.explanation ?? '', ...ex.hints);
    if (ex.stuck) out.push(...workedLines(ex.stuck.steps), ex.stuck.text ?? '');
    if (ex.kind === 'quiz') out.push(ex.options[ex.correct].text, ex.options[ex.correct].why ?? '');
    if (ex.kind === 'essay') out.push(ex.model);
    if (ex.kind === 'order') out.push(...ex.items);
    if (ex.kind === 'match') for (const p of ex.pairs) out.push(p.left, p.right);
    if (ex.kind === 'moves')
      for (const st of ex.steps)
        out.push(st.result, st.options[st.correct].text, st.options[st.correct].why ?? '');
  }
  const scope = initialScope(slide.scene);
  for (const o of slideScenes(slide).flatMap((sc) => sc.objects)) {
    if (o.type !== 'label' && o.type !== 'label3') continue;
    try {
      out.push(typeof o.text === 'string' ? o.text : evalText(o.text, scope as never));
    } catch {
      continue;
    }
  }
  return out.filter(Boolean);
}

function checkEquations(slideId: string, texts: string[], out: Finding[]) {
  const seen = new Set<string>();
  for (const text of texts)
    for (const span of reactionSpans(text)) {
      const eq = parseEquation(span);
      if (!eq || !isReaction(eq)) continue;
      const report = balanceReport(eq);
      if (report.ok) continue;
      const shown = span.replace(/\s+/g, ' ');
      const message = `${shown.length > 160 ? `${shown.slice(0, 157)}...` : shown} is not balanced (${describeImbalance(report)}). Fix the coefficients, or add \\relax inside the equation if it is unbalanced on purpose`;
      if (seen.has(message)) continue;
      seen.add(message);
      out.push(warn(slideId, 'V_UNBALANCED', message));
    }
}

export function checkStandard(lesson: LessonIR): Finding[] {
  const out: Finding[] = [];
  for (const slide of lesson.slides) {
    checkAlt(slide, out);
    checkFills(slide, out);
    checkGoals(slide, out);
    checkTask(slide, out);
    checkAnswerOnScreen(slide, out);
    checkLadder(slide, out);
    checkVoice(slide, out);
    checkEquations(slide.id, equationTexts(slide), out);
  }
  checkEquations(
    '(lesson)',
    (lesson.terms ?? []).map((t) => t.text),
    out
  );
  if (lesson.kind !== 'bank') checkBeats(lesson, out);
  checkRequires(lesson, out);
  return out;
}
