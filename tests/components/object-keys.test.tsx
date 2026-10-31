import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render } from '@testing-library/react';
import { compile } from '@/engine/lang';
import { Scene } from '@/engine';
import { objectKeys } from '@/engine/renderers/svg/keys';

afterEach(() => {
  vi.restoreAllMocks();
});

const oneName = (ir: ReturnType<typeof compile>, id: string) => ({
  ...ir,
  objects: ir.objects.map((o) => ({ ...o, id })),
});

const keyWarnings = (spy: { mock: { calls: unknown[][] } }) =>
  spy.mock.calls.filter((args) => String(args[0]).includes('same key'));

describe('objects that share a name', () => {
  it('get a key per occurrence', () => {
    expect(objectKeys([{ id: 'b' }, { id: 'b' }, {}, { id: 'c' }, { id: 'b' }])).toEqual([
      'b',
      'b~1',
      '2',
      'c',
      'b~2',
    ]);
  });

  it('render without a duplicate key warning on a plane and a numberline', () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    for (const space of ['plane {\n  x: [0, 8]\n  y: [0, 2]', 'numberline {\n  x: [0, 8]']) {
      const ir = compile(
        `scene ${space}\n  for i in range(0, 4) {\n    point f"b{i}" = (i, 1)\n  }\n}`
      );
      render(<Scene ir={oneName(ir, 'b')} />);
    }
    expect(keyWarnings(error)).toEqual([]);
  });

  it('render without a duplicate key warning in 3D', () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const ir = compile(
      'scene space3 {\n  x: [0, 4]\n  y: [0, 4]\n  z: [0, 4]\n  for i in range(0, 3) {\n    segment3 f"s{i}" = (i, 0, 0) -> (i, 1, 0)\n  }\n}'
    );
    render(<Scene ir={oneName(ir, 's')} />);
    expect(keyWarnings(error)).toEqual([]);
  });
});
