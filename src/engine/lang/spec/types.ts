export type PropType =
  | 'num'
  | 'expr'
  | 'str'
  | 'text'
  | 'id'
  | 'flag'
  | 'color'
  | 'pair'
  | 'triple'
  | 'list'
  | 'dict'
  | { enum: readonly string[] };

export interface PropSpec {
  name: string;
  type: PropType;
  required?: boolean;
  // the IR field it lands in when that isn't its own name, false when it lands nowhere directly
  ir?: string | false;
  shows?: string;
  // a row in the docs table; a prop without one is still accepted, its syntax line shows it
  doc?: string;
}

export type Family =
  | 'object'
  | 'object3'
  | 'annotation'
  | 'circuit'
  | 'control'
  | 'state'
  | 'logic'
  | 'timeline'
  | 'exercise'
  | 'body'
  | 'lesson'
  | 'video';

export interface ConstructSpec {
  keyword: string;
  family: Family;
  ir?: string;
  syntax: string;
  doc: string;
  props: readonly PropSpec[];
  common?: readonly PropSpec[];
  example?: string;
}
