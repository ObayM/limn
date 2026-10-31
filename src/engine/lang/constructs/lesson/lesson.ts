import type { Stmt } from '../../ast';
import { lessonSchema, LESSON_IR_VERSION } from '@/engine/ir/lesson';
import type { LessonIR } from '@/engine/ir/lesson';
import { CompileError } from '../../errors';
import { applyRoles, isColorToken, COLOR_TOKENS, STANDARD_ROLES } from '@/engine/roles';
import type { Roles, ColorToken } from '@/engine/roles';
import { LESSON_DIFFICULTIES, LESSON_ICONS, LESSON_KINDS } from '../../icons';
import { Macros, suggest, pStr, pEnum, pStrList } from '../../emit/helpers';
import { emitSlide } from './slide';
import {
  validateMemory,
  validateExerciseIds,
  validateSlideFlow,
  validateBank,
} from '../../emit/validate';

const TERM_KEY = /^[a-z][a-z0-9_]*$/;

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
