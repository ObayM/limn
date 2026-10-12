export function shortNum(n: number): string {
  if (Math.abs(n) < 1e-9) return '0';
  if (Math.abs(n) >= 1) return String(Math.round(n * 100) / 100);
  return String(Number(n.toPrecision(2)));
}

const SUPERSCRIPT = '⁰¹²³⁴⁵⁶⁷⁸⁹';
const superscript = (n: number) =>
  (n < 0 ? '⁻' : '') + String(Math.abs(n)).replace(/\d/g, (d) => SUPERSCRIPT[Number(d)]);

export function sigDigits(digits: number | undefined, fallback = 3): number {
  if (digits === undefined || !Number.isFinite(digits)) return fallback;
  return Math.max(1, Math.min(12, Math.round(digits)));
}

export const roundSig = (x: number, digits?: number): number =>
  Number.isFinite(x) ? Number(x.toPrecision(sigDigits(digits))) : x;

// 2.5 × 10²⁰ in unicode, which reads the same in an svg label, in prose and
// inside $...$ (katex takes × and superscript digits as they are)
export function sciText(x: number, digits?: number): string {
  if (!Number.isFinite(x)) return '?';
  if (x === 0) return '0';
  const [mantissa, exponent] = x.toExponential(sigDigits(digits) - 1).split('e');
  const power = Number(exponent);
  const shown = String(Number(mantissa));
  return power === 0 ? shown : `${shown} × 10${superscript(power)}`;
}

export const needsExponent = (x: number, big: number) =>
  x !== 0 && (Math.abs(x) >= big || Math.abs(x) < 1e-4);

export function sigText(x: number, digits?: number): string {
  if (!Number.isFinite(x)) return '?';
  return needsExponent(x, 1e9) ? sciText(x, digits) : String(roundSig(x, digits));
}

// a meter picks the unit that keeps its digits in front of the point, so a
// 5 mA current reads 5.00 mA and not 0.01 A
export function meterReading(x: number, unit: string): string {
  if (!Number.isFinite(x)) return `? ${unit}`;
  const size = Math.abs(x);
  const [scale, prefix] =
    size === 0 || size >= 0.1 ? [1, ''] : size >= 1e-4 ? [1e3, 'm'] : [1e6, 'µ'];
  const shown = x * scale;
  return `${shown.toFixed(Math.abs(shown) >= 10 ? 1 : 2)} ${prefix}${unit}`;
}
