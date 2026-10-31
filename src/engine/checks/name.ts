import { normalizeName } from '@/engine/chem/normalize';

interface Named {
  answers: readonly string[];
  wrong?: readonly { name: string }[];
}

export function isName(ex: Named, typed: unknown): boolean {
  if (typeof typed !== 'string') return false;
  const t = normalizeName(typed);
  return t !== '' && ex.answers.some((a) => normalizeName(a) === t);
}

export function wrongNameHit(ex: Named, typed: unknown): (w: { name: string }) => boolean {
  const t = typeof typed === 'string' ? normalizeName(typed) : '';
  return (w) => t !== '' && normalizeName(w.name) === t;
}
