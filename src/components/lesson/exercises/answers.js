export { parseNumber, isNumberAnswer, formatAnswer, withinTolerance } from '@/engine/checks/number';

export const sameAnswer = (a, b) => typeof a === 'string' && a.trim() === b?.trim();
