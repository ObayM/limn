import { SPEC, SPACES, specOf, type SpaceType } from '.';
import { OBJECT_COMMON } from './objects';

export const SHOWN_SPACES: readonly SpaceType[] = [
  'plane',
  'numberline',
  'space3',
  'circuit',
  'magnet',
];

export interface SupportRow {
  name: string;
  family: string;
  spaces: readonly SpaceType[];
}

const PLACED = ['object', 'object3', 'annotation', 'circuit', 'magnet'];

export function supportRows(): { constructs: SupportRow[]; effects: SupportRow[] } {
  const constructs = SPEC.filter((s) => PLACED.includes(s.family) || s.spaces).map((s) => ({
    name: s.keyword,
    family: s.family,
    spaces: s.spaces ?? SPACES,
  }));
  const effects = [
    ...OBJECT_COMMON.map((p) => ({
      name: `${p.name}:`,
      family: 'prop',
      spaces: p.spaces ?? SPACES,
    })),
    ...SPEC.flatMap((s) =>
      (s.common ?? [])
        .filter(
          (p) => p.spaces && p.spaces !== OBJECT_COMMON.find((c) => c.name === p.name)?.spaces
        )
        .map((p) => ({ name: `${p.name}: on ${s.keyword}`, family: 'prop', spaces: p.spaces! }))
    ),
    ...['reveal', 'morph', 'repeat'].map((k) => ({
      name: k,
      family: 'logic',
      spaces: specOf(k).spaces ?? SPACES,
    })),
  ];
  return { constructs, effects };
}
