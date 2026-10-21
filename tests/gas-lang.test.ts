import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, it, expect } from 'vitest';
import { compile } from '@/engine/lang';
import { Scene } from '@/engine/runtime/Scene';

describe('gas and cut compile', () => {
  it('compiles a band gas with every default and 50/3 arithmetic', () => {
    const ir = compile(`
scene plane {
  x: [-20, 20]
  y: [-10, 10]
  gas e = (-50/3, 0.5) -> (50/3, -4.5)
}
`);
    expect(ir.objects).toEqual([
      {
        id: 'e',
        type: 'gas',
        from: [-50 / 3, 0.5],
        to: [50 / 3, -4.5],
        count: 50,
        seed: 'e',
        speed: 0.867 * 5,
        free: 0.35,
        r: 10,
        lattice: 1,
        push: 0.2,
        cuts: [],
      },
    ]);
  });

  it('compiles a loop gas with every default', () => {
    const ir = compile(`
scene plane {
  x: [-20, 20]
  y: [-10, 10]
  gas loop along [(-9, -4), (9, -4), (9, 4), (-9, 4)] {
    width: 0.6
  }
}
`);
    expect(ir.objects).toEqual([
      {
        id: 'loop',
        type: 'gas',
        path: [
          [-9, -4],
          [9, -4],
          [9, 4],
          [-9, 4],
        ],
        width: 0.6,
        count: 50,
        seed: 'loop',
        speed: 3,
        free: 0.35,
        r: 6,
        lattice: 0,
        push: 0.2,
        cuts: [],
      },
    ]);
  });

  it('compiles a band with all props and conditions', () => {
    const ir = compile(`
scene plane {
  x: [-20, 20]
  y: [-10, 10]
  bool seen = true
  bool moving = true
  bool battery = true
  bool tinted = false
  bool on = true
  gas e = (-50/3, 0.5) -> (50/3, -4.5) {
    count: 50,
    seed: "phy/24",
    speed: 13/3,
    free: 0.35,
    r: 10,
    lattice: 1,
    push: 0.2,
    electrons: seen,
    run: moving,
    drift: battery,
    mark: tinted,
    show: on
  }
}
`);
    expect(ir.objects).toEqual([
      {
        id: 'e',
        type: 'gas',
        from: [-50 / 3, 0.5],
        to: [50 / 3, -4.5],
        count: 50,
        seed: 'phy/24',
        speed: 13 / 3,
        free: 0.35,
        r: 10,
        lattice: 1,
        push: 0.2,
        electrons: { k: 'id', name: 'seen' },
        run: { k: 'id', name: 'moving' },
        drift: { k: 'id', name: 'battery' },
        mark: { k: 'id', name: 'tinted' },
        visibleIf: { k: 'id', name: 'on' },
        cuts: [],
      },
    ]);
  });

  it('compiles a loop with all props including gap and open', () => {
    const ir = compile(`
scene plane {
  x: [-20, 20]
  y: [-10, 10]
  bool closed = false
  gas loop along [(-9, -4), (9, -4), (9, 4), (1, 4), (-1, 4), (-9, 4)] {
    width: 0.6,
    gap: 3,
    open: not closed,
    count: 120,
    speed: 3,
    r: 6
  }
}
`);
    expect(ir.objects).toEqual([
      {
        id: 'loop',
        type: 'gas',
        path: [
          [-9, -4],
          [9, -4],
          [9, 4],
          [1, 4],
          [-1, 4],
          [-9, 4],
        ],
        width: 0.6,
        gap: 3,
        open: { k: 'un', op: 'not', e: { k: 'id', name: 'closed' } },
        count: 120,
        seed: 'loop',
        speed: 3,
        free: 0.35,
        r: 6,
        lattice: 0,
        push: 0.2,
        cuts: [],
      },
    ]);
  });

  it('converts a numeric seed to its string form', () => {
    const ir = compile(`
scene plane {
  x: [-10, 10]
  y: [-10, 10]
  gas e = (-5, 2) -> (5, -2) {
    seed: 42
  }
}
`);
    expect((ir.objects[0] as any).seed).toBe('42');
  });

  it('attaches cut when cut is after gas', () => {
    const ir = compile(`
scene plane {
  x: [-10, 10]
  y: [-10, 10]
  bool cutShown = true
  bool counting = false
  gas e = (-5, 2) -> (5, -2)
  cut c on e at 0 { show: cutShown, count: counting }
}
`);
    expect(ir.objects).toEqual([
      {
        id: 'e',
        type: 'gas',
        from: [-5, 2],
        to: [5, -2],
        count: 50,
        seed: 'e',
        speed: 0.867 * 4,
        free: 0.35,
        r: 10,
        lattice: 1,
        push: 0.2,
        cuts: [
          {
            id: 'c',
            x: 0,
            show: { k: 'id', name: 'cutShown' },
            count: { k: 'id', name: 'counting' },
          },
        ],
      },
    ]);
  });

  it('attaches cut when cut is before gas', () => {
    const ir = compile(`
scene plane {
  x: [-10, 10]
  y: [-10, 10]
  bool cutShown = true
  bool counting = false
  cut c on e at 0 { show: cutShown, count: counting }
  gas e = (-5, 2) -> (5, -2)
}
`);
    expect(ir.objects).toEqual([
      {
        id: 'e',
        type: 'gas',
        from: [-5, 2],
        to: [5, -2],
        count: 50,
        seed: 'e',
        speed: 0.867 * 4,
        free: 0.35,
        r: 10,
        lattice: 1,
        push: 0.2,
        cuts: [
          {
            id: 'c',
            x: 0,
            show: { k: 'id', name: 'cutShown' },
            count: { k: 'id', name: 'counting' },
          },
        ],
      },
    ]);
  });
});

describe('gas and cut compile errors', () => {
  it('rejects gas outside scene plane', () => {
    expect(() =>
      compile(`
scene numberline {
  x: [0, 10]
  gas e = (0, 0) -> (5, 0)
}
`)
    ).toThrow('gas only works inside a scene plane');
  });

  it('rejects cut outside scene plane', () => {
    expect(() =>
      compile(`
scene numberline {
  x: [0, 10]
  cut c on e at 0
}
`)
    ).toThrow('cut only works inside a scene plane');
  });

  it('rejects gas loop with fewer than 3 points', () => {
    expect(() =>
      compile(`
scene plane {
  x: [-10, 10]
  y: [-10, 10]
  gas loop along [(0, 0), (1, 1)] { width: 0.5 }
}
`)
    ).toThrow('needs a list of at least 3 points');
  });

  it('rejects gas loop missing width', () => {
    expect(() =>
      compile(`
scene plane {
  x: [-10, 10]
  y: [-10, 10]
  gas loop along [(0, 0), (5, 0), (0, 5)]
}
`)
    ).toThrow('a gas loop needs width:');
  });

  it('rejects width on a band', () => {
    expect(() =>
      compile(`
scene plane {
  x: [-10, 10]
  y: [-10, 10]
  gas e = (-5, 2) -> (5, -2) { width: 1 }
}
`)
    ).toThrow('gas has no "width" property');
  });

  it('rejects gap on a band', () => {
    expect(() =>
      compile(`
scene plane {
  x: [-10, 10]
  y: [-10, 10]
  gas e = (-5, 2) -> (5, -2) { gap: 0 }
}
`)
    ).toThrow('gas has no "gap" property');
  });

  it('rejects open on a band', () => {
    expect(() =>
      compile(`
scene plane {
  x: [-10, 10]
  y: [-10, 10]
  bool closed = true
  gas e = (-5, 2) -> (5, -2) { open: not closed }
}
`)
    ).toThrow('gas has no "open" property');
  });

  it('rejects open without gap on loop', () => {
    expect(() =>
      compile(`
scene plane {
  x: [-10, 10]
  y: [-10, 10]
  bool closed = true
  gas loop along [(0, 0), (5, 0), (0, 5)] { width: 1, open: not closed }
}
`)
    ).toThrow('open: needs a gap: to open');
  });

  it('rejects gap out of range or negative', () => {
    expect(() =>
      compile(`
scene plane {
  x: [-10, 10]
  y: [-10, 10]
  gas loop along [(0, 0), (5, 0), (0, 5)] { width: 1, gap: 3 }
}
`)
    ).toThrow('gap: is a segment from 0 to');

    expect(() =>
      compile(`
scene plane {
  x: [-10, 10]
  y: [-10, 10]
  gas loop along [(0, 0), (5, 0), (0, 5)] { width: 1, gap: -1 }
}
`)
    ).toThrow('gap: is a segment from 0 to');
  });

  it('rejects cut on unknown gas id', () => {
    expect(() =>
      compile(`
scene plane {
  x: [-10, 10]
  y: [-10, 10]
  cut c on unknownGas at 0
}
`)
    ).toThrow('"unknownGas" is not a gas here');
  });

  it('rejects cut on a loop gas', () => {
    expect(() =>
      compile(`
scene plane {
  x: [-10, 10]
  y: [-10, 10]
  gas loop along [(0, 0), (5, 0), (0, 5)] { width: 1 }
  cut c on loop at 0
}
`)
    ).toThrow('a cut goes across a straight gas');
  });

  it('rejects a second cut on the same gas', () => {
    expect(() =>
      compile(`
scene plane {
  x: [-10, 10]
  y: [-10, 10]
  gas e = (-5, 2) -> (5, -2)
  cut c1 on e at -1
  cut c2 on e at 1
}
`)
    ).toThrow('already has a cut');
  });

  it('rejects cut x not strictly between band ends', () => {
    expect(() =>
      compile(`
scene plane {
  x: [-10, 10]
  y: [-10, 10]
  gas e = (-5, 2) -> (5, -2)
  cut c on e at -5
}
`)
    ).toThrow('the cut has to be inside the gas');

    expect(() =>
      compile(`
scene plane {
  x: [-10, 10]
  y: [-10, 10]
  gas e = (-5, 2) -> (5, -2)
  cut c on e at 5
}
`)
    ).toThrow('the cut has to be inside the gas');

    expect(() =>
      compile(`
scene plane {
  x: [-10, 10]
  y: [-10, 10]
  gas e = (-5, 2) -> (5, -2)
  cut c on e at 6
}
`)
    ).toThrow('the cut has to be inside the gas');
  });

  it('rejects unknown props on gas and cut', () => {
    expect(() =>
      compile(`
scene plane {
  x: [-10, 10]
  y: [-10, 10]
  gas e = (-5, 2) -> (5, -2) { invalidProp: 1 }
}
`)
    ).toThrow('has no "invalidProp" property');

    expect(() =>
      compile(`
scene plane {
  x: [-10, 10]
  y: [-10, 10]
  gas e = (-5, 2) -> (5, -2)
  cut c on e at 0 { invalidProp: 1 }
}
`)
    ).toThrow('has no "invalidProp" property');
  });

  it('rejects invalid count', () => {
    expect(() =>
      compile(`
scene plane {
  x: [-10, 10]
  y: [-10, 10]
  gas e = (-5, 2) -> (5, -2) { count: 0 }
}
`)
    ).toThrow('count: is a whole number of electrons');

    expect(() =>
      compile(`
scene plane {
  x: [-10, 10]
  y: [-10, 10]
  gas e = (-5, 2) -> (5, -2) { count: 2.5 }
}
`)
    ).toThrow('count: is a whole number of electrons');
  });
});

describe('SSR smoke test', () => {
  it('renders a scene with band gas and cut without NaN', () => {
    const ir = compile(`
scene plane {
  x: [-20, 20]
  y: [-10, 10]
  gas e = (-10, 2) -> (10, -2) { count: 30 }
  cut c on e at 0
}
`);
    const html = renderToStaticMarkup(React.createElement(Scene, { ir }));
    expect(html).toContain('data-gas="e"');
    expect(html).toContain('data-cut="c"');
    expect(html).not.toContain('NaN');
  });

  it('renders a scene with loop gas without NaN', () => {
    const ir = compile(`
scene plane {
  x: [-20, 20]
  y: [-10, 10]
  gas loop along [(-8, -4), (8, -4), (8, 4), (-8, 4)] {
    width: 0.8,
    gap: 1
  }
}
`);
    const html = renderToStaticMarkup(React.createElement(Scene, { ir }));
    expect(html).toContain('data-gas="loop"');
    expect(html).not.toContain('NaN');
  });
});
