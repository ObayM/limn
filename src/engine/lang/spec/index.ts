import type { DocEntry } from '../docs/types';
import type { ConstructSpec, PropSpec, PropType, SpaceType } from './types';
import { OBJECTS } from './objects';
import { CHARTS } from './charts';
import { CHEM } from './chem';
import { ANNOTATIONS } from './annotations';
import { OBJECTS3 } from './objects3';
import { PARTS } from './circuit';
import { MAGNET } from './magnet';
import { CONTROLS } from './controls';
import { STATE } from './state';
import { LOGIC } from './logic';
import { TIMELINE } from './timeline';
import { FLOW, TIMELINE_SPEC } from './diagram';
import { VIDEO } from './video';
import { LESSON } from './lesson';
import { SCENE } from './scene';
import { BODY } from './body';
import { EXERCISES } from './exercises';

export type { ConstructSpec, PropSpec, PropType, Family, SpaceType } from './types';
export { SPACES, FLAT } from './types';

export const SPEC: readonly ConstructSpec[] = [
  ...OBJECTS,
  ...CHARTS,
  ...CHEM,
  ...ANNOTATIONS,
  ...OBJECTS3,
  ...PARTS,
  ...MAGNET,
  ...CONTROLS,
  ...STATE,
  ...LOGIC,
  ...TIMELINE,
  ...FLOW,
  ...TIMELINE_SPEC,
  ...VIDEO,
  ...LESSON,
  ...SCENE,
  ...BODY,
  ...EXERCISES,
];

const BY_KEYWORD = new Map(SPEC.map((s) => [s.keyword, s]));

export function specOf(keyword: string): ConstructSpec {
  const spec = BY_KEYWORD.get(keyword);
  if (!spec) throw new Error(`no spec for "${keyword}"`);
  return spec;
}

export function propsOf(spec: ConstructSpec): readonly PropSpec[] {
  const own = new Set(spec.props.map((p) => p.name));
  return [...spec.props, ...(spec.common ?? []).filter((p) => !own.has(p.name))];
}

const NAMED: readonly SpaceType[] = ['plane', 'numberline', 'space3', 'circuit', 'magnet'];

export function spaceWords(spaces: readonly SpaceType[]): string {
  const named = NAMED.filter((t) => spaces.includes(t)).map((t) => `a ${t}`);
  return named.length > 1
    ? `${named.slice(0, -1).join(', ')} or ${named[named.length - 1]}`
    : named[0];
}

export function propNames(spec: ConstructSpec): string[] {
  return propsOf(spec).map((p) => p.name);
}

const SHOWN: Record<Exclude<PropType, { enum: readonly string[] }>, string> = {
  num: 'number',
  expr: 'expr',
  str: 'string',
  text: 'string',
  id: 'id',
  flag: 'flag',
  color: 'color',
  pair: '(x, y)',
  point: '(x, y) or (x, y, z)',
  triple: '(x, y, z)',
  list: 'list',
  dict: 'dict',
};

export function shownType(p: PropSpec): string {
  if (p.shows) return p.shows;
  return typeof p.type === 'string' ? SHOWN[p.type] : p.type.enum.join(' | ');
}

export function docEntry(spec: ConstructSpec): DocEntry {
  const rows = spec.props.filter((p) => p.doc !== undefined);
  return {
    keyword: spec.keyword,
    syntax: spec.syntax,
    description: spec.doc,
    ...(rows.length && {
      props: rows.map((p) => ({
        name: p.name,
        type: shownType(p),
        description: p.doc!,
        ...(p.required && { required: true }),
      })),
    }),
    ...(spec.example !== undefined && { example: spec.example }),
    ...(spec.tier && { tier: spec.tier }),
  };
}

// one-letter props (t, r, w, h) are left out: highlighted, they'd light up every variable of that name
export function highlightWords(): string[] {
  return [
    ...new Set(SPEC.flatMap((s) => [s.keyword, ...propNames(s).filter((n) => n.length > 1)])),
  ];
}
