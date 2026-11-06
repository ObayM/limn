import { CARRIERS } from '@/engine/ir/schema';
import { CompileError } from '../../errors';
import { cBool, suggest } from '../../emit/helpers';
import type { SpaceModule } from '../../emit/ctx';
import { circuitNames } from '@/engine/circuit/parts';
import { CIRCUIT_NAME, checkCircuit } from './check';

export const circuitSpace: SpaceModule = {
  space: 'circuit',
  props: ['probe', 'height', 'carriers'],
  open(s, cScope) {
    const probeV = s.props.get('probe');
    const probe = probeV === true || (probeV !== undefined && cBool(probeV, cScope, s.ln));
    const carriersV = s.props.get('carriers');
    if (carriersV !== undefined && (carriersV === true || carriersV.k !== 'id'))
      throw new CompileError(
        `carriers: is ${CARRIERS.join(', ')}, or the name of a choice between them`,
        s.ln
      );
    for (const key of ['grid', 'axes', 'aspect'])
      if (s.props.has(key))
        throw new CompileError(`a circuit scene has no ${key}: it is drawn to scale`, s.ln);
    return {
      axes: false,
      aspect: 'equal',
      ...(probe && { probe: true }),
      ...(s.props.get('height') === true && { height: true }),
    };
  },
  zoom: 'a circuit cannot zoom; its x: and y: must be constant',
  close(s, ctx) {
    const carriersV = s.props.get('carriers');
    if (!carriersV || carriersV === true || carriersV.k !== 'id') return;
    const name = carriersV.name;
    const fixed = CARRIERS.find((c) => c === name);
    const bound = ctx.ir.state[name];
    if (fixed) ctx.ir.space.carriers = fixed;
    else if (bound?.type !== 'enum')
      throw new CompileError(
        `carriers: "${name}" is not ${CARRIERS.join(', ')} or a choice declared here${suggest(name, CARRIERS)}`,
        s.ln
      );
    else {
      const odd = bound.options.find((o: string) => !CARRIERS.some((c) => c === o));
      if (odd !== undefined)
        throw new CompileError(
          `carriers: choice "${name}" offers "${odd}", but carriers are only ${CARRIERS.join(', ')}`,
          s.ln
        );
      ctx.ir.space.carriers = { bind: name };
    }
  },
  readOff: 'the circuit',
  setUp: 'a part',
  reading: CIRCUIT_NAME,
  readings: circuitNames,
  check: (ctx) =>
    checkCircuit(ctx.ir, ctx.derivedRefs, ctx.partLines, (ctx.link.circuits ?? 1) > 1),
};
