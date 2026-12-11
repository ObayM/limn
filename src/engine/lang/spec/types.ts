import type { AiTier } from '../docs/types';

export type PropType =
  | 'num'
  | 'expr'
  | 'str'
  | 'text'
  | 'id'
  | 'flag'
  | 'color'
  | 'pair'
  | 'point'
  | 'triple'
  | 'list'
  | 'dict'
  | { enum: readonly string[] };

export const SPACES = [
  'plane',
  'numberline',
  'geometry',
  'free',
  'space3',
  'circuit',
  'magnet',
] as const;
export type SpaceType = (typeof SPACES)[number];
export const FLAT: readonly SpaceType[] = ['plane', 'geometry', 'free', 'circuit', 'magnet'];

export interface PropSpec {
  name: string;
  type: PropType;
  required?: boolean;
  // the IR field it lands in when that isn't its own name, false when it lands nowhere directly
  ir?: string | false;
  shows?: string;
  // a row in the docs table; a prop without one is still accepted, its syntax line shows it
  doc?: string;
  spaces?: readonly SpaceType[];
}

export type Family =
  | 'object'
  | 'object3'
  | 'annotation'
  | 'circuit'
  | 'magnet'
  | 'control'
  | 'state'
  | 'logic'
  | 'timeline'
  | 'exercise'
  | 'body'
  | 'lesson'
  | 'video'
  | 'diagram';

export interface ConstructSpec {
  keyword: string;
  family: Family;
  // where it draws; anywhere else is a compile error. absent means every space
  spaces?: readonly SpaceType[];
  ir?: string;
  syntax: string;
  doc: string;
  props: readonly PropSpec[];
  common?: readonly PropSpec[];
  example?: string;
  // which slice of the AI prompt carries it; absent means the section's
  tier?: AiTier;
}
