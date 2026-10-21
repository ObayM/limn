import { z } from 'zod';
import { sceneSchema } from './schema';

export const VIDEO_IR_VERSION = 1;

const value = z.union([z.number(), z.boolean(), z.string()]);

const item = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('line'),
    size: z.enum(['big', 'text']),
    parts: z.array(z.string().min(1)).min(1),
  }),
  z.object({ kind: z.literal('set'), values: z.record(z.string(), value) }),
  z.object({
    kind: z.literal('animate'),
    to: z.record(z.string(), z.number()),
    dur: z.number().positive(),
    ease: z.enum(['linear', 'easeIn', 'easeOut', 'easeInOut']),
  }),
  z.object({ kind: z.literal('pause'), seconds: z.number().positive() }),
]);

const screen = z.object({
  title: z.string(),
  say: z.string().optional(),
  items: z.array(item),
});

const shot = z.object({
  id: z.string(),
  title: z.string(),
  scene: sceneSchema.optional(),
  enter: z.object({ kind: z.literal('zoom'), x: z.number(), y: z.number() }).optional(),
  screens: z.array(screen).min(1),
});

export const videoSchema = z.object({
  version: z.literal(VIDEO_IR_VERSION),
  slug: z.string().min(1),
  title: z.string(),
  lang: z.enum(['ar', 'en']),
  subject: z.enum(['math', 'physics']),
  lesson: z.string().optional(),
  shots: z.array(shot).min(1),
});

export type VideoIR = z.infer<typeof videoSchema>;
export type VideoShot = VideoIR['shots'][number];
export type VideoScreen = VideoShot['screens'][number];
export type VideoItem = VideoScreen['items'][number];
