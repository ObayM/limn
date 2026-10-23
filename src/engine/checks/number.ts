import { sciText, needsExponent } from '@/engine/format';

const UNSIGNED = String.raw`(?:\d+(?:\.\d*)?|\.\d+)`;
const NUMBER = `[+-]?${UNSIGNED}`;
const PLAIN_NUMBER = new RegExp(`^${NUMBER}(?:e[+-]?\\d+)?$`, 'i');
const FRACTION = new RegExp(`^(${NUMBER})/(${UNSIGNED})$`);
const POWER_OF_TEN = new RegExp(`^(?:(${NUMBER})[×x*·])?10\\^[({]?([+-]?\\d+)[)}]?$`, 'i');
const SUPERSCRIPT = '⁰¹²³⁴⁵⁶⁷⁸⁹';

const finite = (n: number) => (Number.isFinite(n) ? n : NaN);

// a student writes 2.5e20 the way the book does, 2.5 × 10^20, and a phone
// keyboard offers x or * for the cross and sometimes real superscripts
export function parseNumber(v: unknown): number {
  if (typeof v === 'number') return finite(v);
  if (typeof v !== 'string') return NaN;
  const s = v
    .trim()
    .replace(/−/g, '-')
    .replace(
      /[⁰¹²³⁴-⁹⁺⁻]+/g,
      (run) =>
        '^' +
        [...run].map((c) => (c === '⁻' ? '-' : c === '⁺' ? '+' : SUPERSCRIPT.indexOf(c))).join('')
    )
    .replace(/\s*([×x*·^/])\s*/gi, '$1');
  if (PLAIN_NUMBER.test(s)) return finite(Number(s));
  const fraction = FRACTION.exec(s);
  if (fraction) return finite(Number(fraction[1]) / Number(fraction[2]));
  const power = POWER_OF_TEN.exec(s);
  return power ? finite(Number(`${power[1] ?? '1'}e${power[2]}`)) : NaN;
}

export const isNumberAnswer = (v: unknown) => !Number.isNaN(parseNumber(v));

type Tolerant = { tolerance: number; relTolerance?: number };

// a percent tolerance replaces the absolute one: next to an answer like
// 1.6e-19 any absolute slack would accept zero. the last term is float noise,
// since a worked-out 2.5e20 is rarely the same double as a typed one
export function withinTolerance(n: number, target: number, ex: Tolerant): boolean {
  const size = Math.abs(target);
  const slack = ex.relTolerance ? ex.relTolerance * size : Math.max(ex.tolerance, 1e-9);
  return Math.abs(n - target) <= Math.max(slack, size * 1e-12);
}

export function formatAnswer(value: number, tolerance = 0, relTolerance = 0): string {
  // past 1e15 a plain number is no longer exact anyway, and under 1e-4 the
  // fixed places below would print 1.6e-19 as 0
  if (needsExponent(value, 1e15)) {
    return sciText(value, relTolerance > 0 ? Math.ceil(-Math.log10(relTolerance)) + 1 : 4);
  }
  const places = tolerance > 1e-9 ? Math.max(2, Math.ceil(-Math.log10(tolerance))) : 4;
  return String(Number(value.toFixed(Math.min(places, 6))));
}
