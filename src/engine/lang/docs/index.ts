import type { AiTier, AiTopic, DocEntry, DocSection } from './types';
import { AI_TOPICS } from './types';
import { lessonSection } from './sections/lesson';
import { exercisesSection } from './sections/exercises';
import { sceneSection } from './sections/scene';
import { objectsSection } from './sections/objects';
import { annotationsSection } from './sections/annotations';
import { space3Section } from './sections/space3';
import { circuitSection } from './sections/circuit';
import { atomsSection, organicSection } from './sections/chem';
import { magnetSection } from './sections/magnet';
import { controlsSection } from './sections/controls';
import { timelineSection } from './sections/timeline';
import { flowSection } from './sections/flow';
import { chartsSection } from './sections/charts';
import { datesSection } from './sections/dates';
import { logicSection } from './sections/logic';
import { expressionsSection } from './sections/expressions';
import { videoSection } from './sections/video';
import { LIMN_COOKBOOK } from './cookbook';
import { LIMN_ERRORS } from './errors';

export type { DocProp, DocEntry, DocSection } from './types';

export const LIMN_DOCS = {
  tagline: 'A language for interactive math lessons.',
  intro: `Limn compiles to the IR that powers Mathly's interactive lesson engine.
The compiler runs at seed-time or on the server, and its output is validated data —
it never executes code, so it is safe to compile AI-generated source.

A Limn file is one of two things:
  • a bare "scene <type> { ... }" block — a single interactive visualization, or
  • a "lesson \\"Title\\" { ... }" block — a full lesson of composed slides.

Block structure is brace-delimited. Object/control properties go in a trailing
"{ key: value }" block whose opening "{" is on the same line as the statement.`,
  sections: [
    lessonSection,
    exercisesSection,
    sceneSection,
    objectsSection,
    chartsSection,
    annotationsSection,
    space3Section,
    circuitSection,
    magnetSection,
    flowSection,
    datesSection,
    atomsSection,
    organicSection,
    controlsSection,
    timelineSection,
    logicSection,
    expressionsSection,
    videoSection,
  ],
};

const COMPLETE_EXAMPLE = `# derivative as slope of tangent
scene plane {
  x: [-5, 5]
  y: [-5, 5]
  grid
  axes

  param t = 0 { range: [-3, 3] }
  bool show = false

  curve f = x^2 { color: primary }
  point p = (t, t^2) { drag: x -> t, color: accent }
  line tan { through: p, slope: 2*t, style: dashed, show: show }

  label at (t, t^2+0.6) = "slope = \${2*t}" { show: show }

  slider t { label: "move the point" }
  toggle show { label: "show tangent line" }

  step "here's f(x) = x²"
  step "the tangent at x has slope 2x" { set: { show: true } }
  step "drag the point and watch the slope update" { animate: { t: 3 }, dur: 2000, ease: easeInOut }
}`;

export function docsToCompletions() {
  return LIMN_DOCS.sections.flatMap((section) =>
    section.entries.map((entry) => ({
      label: entry.keyword,
      type: 'keyword',
      detail: entry.syntax,
      info: entry.description,
    }))
  );
}

const tierOf = (entry: DocEntry, section: DocSection): AiTier =>
  entry.tier ?? section.tier ?? 'core';

// the prompt is a small core plus the topics a request needs, so the language can grow
// without every feature costing every generation its share of the budget
export function toAIContext({ topics = [] }: { topics?: readonly AiTopic[] } = {}): string {
  const wanted = new Set<AiTier>(['core', ...topics]);
  const lines: string[] = [
    `Limn — ${LIMN_DOCS.tagline}`,
    '',
    LIMN_DOCS.intro,
    '',
    'IMPORTANT: Return ONLY valid Limn source. No markdown fences, no explanation.',
    '',
    '# LANGUAGE REFERENCE',
    '',
  ];

  for (const section of LIMN_DOCS.sections) {
    if (section.ai === false) continue;
    const entries = section.entries.filter((e) => wanted.has(tierOf(e, section)));
    if (!entries.length) continue;
    lines.push(`## ${section.title}`);
    lines.push(section.description);
    lines.push('');

    for (const entry of entries) {
      lines.push(`### ${entry.keyword}`);
      lines.push(`Syntax: ${entry.syntax}`);
      lines.push(entry.description);
      if (entry.props?.length) {
        lines.push('Props:');
        for (const p of entry.props) {
          lines.push(`  ${p.name} (${p.type})${p.required ? ' [required]' : ''}: ${p.description}`);
        }
      }
      if (entry.example) {
        lines.push('Example:');
        lines.push(
          entry.example
            .split('\n')
            .map((l) => '  ' + l)
            .join('\n')
        );
      }
      lines.push('');
    }
  }

  lines.push('# COMPLETE EXAMPLE');
  lines.push('');
  lines.push(COMPLETE_EXAMPLE);
  lines.push('');

  if (wanted.has('patterns')) {
    lines.push('# COOKBOOK — reach for these patterns, not just raw syntax');
    lines.push('');
    for (const entry of LIMN_COOKBOOK) {
      lines.push(`## ${entry.title}`);
      lines.push(entry.description);
      lines.push(entry.source);
      lines.push('');
    }
  }

  if (wanted.has('errors')) {
    lines.push('# COMMON ERRORS — if you get one of these, here is the fix');
    lines.push('');
    for (const err of LIMN_ERRORS) {
      lines.push(`## ${err.code}: ${err.title}`);
      lines.push(err.explanation);
      lines.push('bad:');
      lines.push(err.bad);
      lines.push('good:');
      lines.push(err.good);
      lines.push('');
    }
  }

  return lines.join('\n');
}

const EXTRA_SIGNS: Partial<Record<AiTopic, RegExp>> = {
  space3: /\b3d\b|three[- ]dimension|ثلاثي|فراغ/i,
  circuit: /\b(current|voltage|resistance|ohm|electric\w*)\b|دائر|تيار|جهد|مقاوم/i,
  magnet: /\b(magnets?|magnetic|magnetism|flux|fields?|compass|tesla|solenoid)\b|مغناطيس|مجال|فيض/i,
  charts: /\b(charts?|data|trends?|ctg|partograph|vitals|titration|measured)\b|رسم بياني|بيانات/i,
  'lesson-extras': /\{term:|\$\{|\bglossary\b/i,
  atoms:
    /\b(orbitals?|aufbau|hund|periodic|electrons?|cations?|unpaired|paramagnetic|tubes?|precipitates?|effervescence|reagents?|limewater)\b|كيمياء|الجدول الدوري|المدار|راسب|أنبوبة|انبوبة|كشف|أنيون/i,
  organic:
    /\b(molecules?|smiles|organic|alkane|alkene|alkyne|alkyl|ethanol|benzene|isomers?|methane|ethene|ethyne|tetrahedr\w*|reactions?|iupac)\b|كيمياء|عضو/i,
  errors: /\bline \d+(:\d+)?:|\berror\b/i,
};

// which topics a request or a source being revised needs: any keyword the topic documents,
// plus a few plain words for it
export function topicsFor(text: string): AiTopic[] {
  const words = new Set(text.toLowerCase().match(/[a-z][a-z0-9]*/g) ?? []);
  const found = new Set<AiTopic>();
  for (const section of LIMN_DOCS.sections) {
    if (section.ai === false) continue;
    for (const entry of section.entries) {
      const tier = tierOf(entry, section);
      if (tier !== 'core' && words.has(entry.keyword.toLowerCase())) found.add(tier);
    }
  }
  for (const topic of AI_TOPICS) if (EXTRA_SIGNS[topic]?.test(text)) found.add(topic);
  return AI_TOPICS.filter((t) => found.has(t));
}

// a whole lesson leans on the cookbook's patterns; a scene only needs what its request names
export function contextFor(kind: 'lesson' | 'scene', text: string): string {
  const topics = topicsFor(text);
  return toAIContext({ topics: kind === 'lesson' ? ['patterns', ...topics] : topics });
}
