export { compile, compileLesson, CompileError, formatCompileError } from './engine/lang';
export { sceneSchema } from './engine/ir/schema';
export { lessonSchema, LESSON_IR_VERSION } from './engine/ir/lesson';
export type { LessonIR } from './engine/ir/lesson';
export type { SceneIR, SceneObject, Scope } from './engine/ir/types';
