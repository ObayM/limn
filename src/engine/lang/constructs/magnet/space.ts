import { MAGNET_UNITS, MAX_FIELD_LINES } from '@/engine/ir/schema';
import { CompileError } from '../../errors';
import { cNum, suggest } from '../../emit/helpers';
import type { SpaceModule } from '../../emit/ctx';
import { magnetNames, READING } from '@/engine/magnet/parts';
import { checkMagnet } from './check';

export const magnetSpace: SpaceModule = {
  space: 'magnet',
  props: ['unit', 'lines', 'mu'],
  open(s, cScope) {
    for (const key of ['grid', 'axes', 'aspect'])
      if (s.props.has(key))
        throw new CompileError(`a magnet scene has no ${key}: it is drawn to scale`, s.ln);
    const unitV = s.props.get('unit');
    let unit: (typeof MAGNET_UNITS)[number] | undefined;
    if (unitV !== undefined) {
      const name = unitV !== true && (unitV.k === 'id' || unitV.k === 'str') ? unitV : null;
      const word = name && (name.k === 'id' ? name.name : name.v);
      unit = MAGNET_UNITS.find((u) => u === word);
      if (!unit)
        throw new CompileError(
          `unit: is ${MAGNET_UNITS.join(' or ')}, what one unit of the scene means${typeof word === 'string' ? suggest(word, MAGNET_UNITS) : ''}`,
          s.ln
        );
    }
    const linesV = s.props.get('lines');
    let lines: number | undefined;
    if (linesV !== undefined) {
      if (linesV === true)
        throw new CompileError('lines: needs a number of lines per source', s.ln);
      lines = cNum(linesV, cScope, s.ln);
      if (!Number.isInteger(lines) || lines < 0 || lines > MAX_FIELD_LINES)
        throw new CompileError(
          `lines: is how many field lines each source draws, a whole number from 0 to ${MAX_FIELD_LINES}`,
          s.ln
        );
    }
    return {
      axes: false,
      aspect: 'equal',
      ...(unit && { unit }),
      ...(lines !== undefined && { lines }),
    };
  },
  zoom: 'a magnet scene cannot zoom; its x: and y: must be constant',
  close(s, ctx) {
    const muV = s.props.get('mu');
    if (muV === undefined) return;
    if (muV === true) throw new CompileError('mu: needs a value, like mu: 4 * PI * 1e-7', s.ln);
    ctx.ir.space.mu = ctx.lowerR(muV, {}, s.ln);
  },
  readOff: 'the field',
  setUp: 'a source',
  reading: READING,
  readings: magnetNames,
  check: checkMagnet,
};
