import { describe, it, expect } from 'vitest';
import { worldDelta3, applyDrag3 } from '@/engine/runtime/drag';
import { spaceCoords3 } from '@/engine/renderers/svg/coords3';

const D: [number, number] = [-4, 4];
const view = (az: number, el: number) => spaceCoords3(D, D, D, 640, 460, az, el).project3;

const AT: [number, number, number] = [1, -0.5, 2];

const pointerFor = (
  project3: ReturnType<typeof view>,
  move: [number, number, number]
): [number, number] => {
  const [ax, ay] = project3(...AT);
  const [bx, by] = project3(AT[0] + move[0], AT[1] + move[1], AT[2] + move[2]);
  return [bx - ax, by - ay];
};

describe('turning a pointer move into a move in space', () => {
  describe.each([
    [55, 26],
    [200, 60],
    [-30, 10],
  ])('seen from azimuth %d, elevation %d', (az, el) => {
    const project3 = view(az, el);

    it.each([
      ['x', [2, 0, 0], 2],
      ['y', [0, -1.5, 0], -1.5],
      ['z', [0, 0, 0.75], 0.75],
    ] as const)('reads a move along %s back as that distance', (axis, move, want) => {
      const got = worldDelta3(project3, AT, axis, pointerFor(project3, [...move]));
      expect(got).not.toBeNull();
      expect(got![0]).toBeCloseTo(want, 2);
    });

    it('keeps only the part of the move that runs along the axis', () => {
      const [dx, dy] = pointerFor(project3, [1, 0, 0]);
      const sideways: [number, number] = [-dy * 3, dx * 3];
      const got = worldDelta3(project3, AT, 'x', [dx * 2 + sideways[0], dy * 2 + sideways[1]]);
      expect(got![0]).toBeCloseTo(2, 2);
    });

    it.each([
      ['xy', [1.5, -1, 0], [1.5, -1]],
      ['xz', [-2, 0, 0.5], [-2, 0.5]],
      ['yz', [0, 1, -1], [1, -1]],
    ] as const)('reads a move across the %s plane back as both distances', (axes, move, want) => {
      const got = worldDelta3(project3, AT, axes, pointerFor(project3, [...move]));
      expect(got).not.toBeNull();
      expect(got![0]).toBeCloseTo(want[0], 2);
      expect(got![1]).toBeCloseTo(want[1], 2);
    });
  });

  it('gives up on an axis that points straight at the eye', () => {
    expect(worldDelta3(view(0, 0), AT, 'x', [30, 10])).toBeNull();
    expect(worldDelta3(view(0, 90), AT, 'z', [30, 10])).toBeNull();
  });

  it('gives up on a plane seen edge on', () => {
    expect(worldDelta3(view(55, 0), AT, 'xy', [30, 10])).toBeNull();
    expect(worldDelta3(view(0, 20), AT, 'xz', [30, 10])).toBeNull();
  });
});

describe('applying a 3d drag to its params', () => {
  it('adds the move to where each param started', () => {
    expect(applyDrag3({ axis: 'xz', bind: 'a', bind2: 'c' }, { a: 1, c: -2 }, [0.5, 1.25])).toEqual(
      { a: 1.5, c: -0.75 }
    );
  });

  it('snaps each param to its own step', () => {
    expect(
      applyDrag3({ axis: 'xy', bind: 'a', bind2: 'b', snap: [1, 0.5] }, { a: 0, b: 0 }, [1.4, 0.3])
    ).toEqual({ a: 1, b: 0.5 });
    expect(applyDrag3({ axis: 'z', bind: 'c', snap: 'grid' }, { c: 2 }, [-0.6])).toEqual({ c: 1 });
  });
});
