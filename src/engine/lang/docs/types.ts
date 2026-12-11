export const AI_TOPICS = [
  'space3',
  'circuit',
  'magnet',
  'flow',
  'timeline',
  'charts',
  'annotations',
  'exercises-advanced',
  'lesson-extras',
  'patterns',
  'composition',
  'atoms',
  'organic',
  'errors',
] as const;
export type AiTopic = (typeof AI_TOPICS)[number];
export type AiTier = 'core' | AiTopic;

export interface DocProp {
  name: string;
  type: string;
  description: string;
  required?: boolean;
}

export interface DocEntry {
  keyword: string;
  syntax: string;
  description: string;
  props?: DocProp[];
  example?: string;
  tier?: AiTier;
}

export interface DocSection {
  id: string;
  title: string;
  description: string;
  entries: DocEntry[];
  ai?: false;
  tier?: AiTier;
}
