import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, it, expect } from 'vitest';
import { compile, compileLesson } from '@/engine/lang';
import { Scene } from '@/engine';
import { MathNotationProvider } from '@/engine/artex/context';

// smoke test: server-render every scene in the flagship lesson to SVG. this
// exercises the v2 IR → runtime path (evalExpr over every primitive) and would
// catch a render crash that tsc can't. drag/effects don't run under SSR, but
// the initial render evaluates all objects, which is what we care about.

const differentiation1 = compileLesson(
  readFileSync(
    fileURLToPath(new URL('./fixtures/lessons/differentiation-1.prism', import.meta.url)),
    'utf8'
  )
);

describe('v2 scene render (SSR smoke)', () => {
  const sceneSlides = differentiation1.slides.filter((s) => s.scene);

  it('has scenes to render', () => {
    expect(sceneSlides.length).toBeGreaterThan(0);
  });

  for (const slide of sceneSlides) {
    it(`renders "${slide.title}" to SVG without throwing`, () => {
      const html = renderToStaticMarkup(React.createElement(Scene, { ir: slide.scene! }));
      expect(html).toContain('<svg');
      // no unresolved template markers or NaN coords leaking into output
      expect(html).not.toContain('NaN');
      expect(html).not.toContain('${');
    });
  }
});

describe('hotspot tap layer + marker render to clean SVG (P3 step 24)', () => {
  const ir = compile(
    'scene plane {\n  x: [-5, 5]\n  y: [-5, 5]\n  grid\n  axes\n  curve f = x^2\n}'
  );

  it('renders the tap-catcher rect when onTap is passed', () => {
    const html = renderToStaticMarkup(React.createElement(Scene, { ir, onTap: () => {} }));
    expect(html).toContain('crosshair');
    expect(html).not.toContain('NaN');
  });

  it('renders a marker circle at the tapped point', () => {
    const html = renderToStaticMarkup(
      React.createElement(Scene, { ir, marker: { x: 2, y: 4, correct: true } })
    );
    expect(html).toContain('<circle');
    expect(html).not.toContain('NaN');
  });

  it('renders neither when onTap/marker are absent (no regression)', () => {
    const html = renderToStaticMarkup(React.createElement(Scene, { ir }));
    expect(html).not.toContain('crosshair');
  });
});

describe('reveal phase gates object visibility (P3 step 25)', () => {
  const ir = compile(
    'scene plane {\n  x: [-5, 5]\n  y: [-5, 5]\n  curve guess = 0 { color: neutral }\n  reveal {\n    curve f = (x-1)^2 - 3 { color: primary, width: 3 }\n  }\n}'
  );

  it('hides the revealed curve until revealed=true', () => {
    const html = renderToStaticMarkup(React.createElement(Scene, { ir, revealed: false }));
    expect((html.match(/<path/g) ?? []).length).toBe(1);
  });

  it('shows both curves once revealed', () => {
    const html = renderToStaticMarkup(React.createElement(Scene, { ir, revealed: true }));
    expect((html.match(/<path/g) ?? []).length).toBe(2);
  });

  it('defaults to hidden when revealed is omitted', () => {
    const html = renderToStaticMarkup(React.createElement(Scene, { ir }));
    expect((html.match(/<path/g) ?? []).length).toBe(1);
  });
});

describe('InputLayer draw capture renders to clean SVG (P3 step 26)', () => {
  const ir = compile(
    'scene plane {\n  x: [-5, 5]\n  y: [-5, 5]\n  grid\n  axes\n  curve f = x^2\n}'
  );

  it('renders the capture rect for curve mode when not disabled', () => {
    const html = renderToStaticMarkup(
      React.createElement(Scene, {
        ir,
        inputLayer: { mode: 'curve', value: null, onChange: () => {} },
      })
    );
    expect(html).toContain('crosshair');
    expect(html).not.toContain('NaN');
  });

  it('renders a committed curve as a polyline', () => {
    const html = renderToStaticMarkup(
      React.createElement(Scene, {
        ir,
        inputLayer: {
          mode: 'curve',
          value: [
            [-2, 4],
            [0, 0],
            [2, 4],
          ],
          onChange: () => {},
        },
      })
    );
    expect(html).toContain('<polyline');
    expect(html).not.toContain('NaN');
  });

  it('renders committed points as circles, not a polyline', () => {
    const html = renderToStaticMarkup(
      React.createElement(Scene, {
        ir,
        inputLayer: {
          mode: 'points',
          value: [
            [-1, 1],
            [1, 1],
          ],
          onChange: () => {},
        },
      })
    );
    expect(html).toContain('<circle');
    expect(html).not.toContain('<polyline');
  });

  it('suppresses the capture rect once disabled, but keeps the drawn value visible', () => {
    const html = renderToStaticMarkup(
      React.createElement(Scene, {
        ir,
        inputLayer: {
          mode: 'curve',
          value: [
            [-2, 4],
            [2, 4],
          ],
          onChange: () => {},
          disabled: true,
        },
      })
    );
    expect(html).not.toContain('crosshair');
    expect(html).toContain('<polyline');
  });

  it('renders nothing extra when inputLayer is absent (no regression)', () => {
    const html = renderToStaticMarkup(React.createElement(Scene, { ir }));
    expect(html).not.toContain('crosshair');
    expect(html).not.toContain('<polyline');
  });
});

describe('P2.17 primitives render to clean SVG', () => {
  const cases: Record<string, string> = {
    'parametric curve':
      'scene plane {\n  x: [-2, 2]\n  y: [-2, 2]\n  curve c = (cos(t), sin(t)) { t: [0, 2*PI] }\n}',
    'area under a curve':
      'scene plane {\n  x: [-3, 3]\n  y: [-1, 9]\n  curve f = x^2\n  area a = x^2 { from: 0, to: 2, opacity: 0.2 }\n}',
    'area between two curves':
      'scene plane {\n  x: [-3, 3]\n  y: [-3, 9]\n  area band = x^2 { lower: -1 }\n}',
  };
  for (const [name, src] of Object.entries(cases)) {
    it(name, () => {
      const ir = compile(src);
      const html = renderToStaticMarkup(React.createElement(Scene, { ir }));
      expect(html).toContain('<path');
      expect(html).not.toContain('NaN');
    });
  }
});

describe('P5.37 image object renders to clean SVG', () => {
  const imgSrc =
    'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
  const ir = compile(
    `scene plane {\n  x: [-5, 5]\n  y: [-5, 5]\n  image logo = (-1, -1) { w: 2, h: 2, src: "${imgSrc}", alt: "a small placeholder square" }\n}`
  );

  it('renders an <image> with the accessible alt text and no NaN coords', () => {
    const html = renderToStaticMarkup(React.createElement(Scene, { ir }));
    expect(html).toContain('<image');
    expect(html).toContain('aria-label="a small placeholder square"');
    expect(html).not.toContain('NaN');
  });
});

describe('curve breaks its stroke across a vertical asymptote', () => {
  const pathD = (src: string) => {
    const ir = compile(src);
    const html = renderToStaticMarkup(React.createElement(Scene, { ir }));
    expect(html).not.toContain('NaN');
    const match = html.match(/<path d="([^"]+)"/);
    if (!match) throw new Error('no <path> found');
    return match[1];
  };

  it('tan(x) over a domain spanning its pole gets more than one subpath', () => {
    const d = pathD('scene plane {\n  x: [-2, 2]\n  y: [-8, 8]\n  curve t = tan(x)\n}');
    expect((d.match(/M/g) ?? []).length).toBeGreaterThan(1);
  });

  it('1/x over a domain spanning its pole gets more than one subpath', () => {
    const d = pathD('scene plane {\n  x: [-2, 2]\n  y: [-8, 8]\n  curve f = 1/x\n}');
    expect((d.match(/M/g) ?? []).length).toBeGreaterThan(1);
  });

  it('a continuous curve over the same viewport stays a single subpath', () => {
    const d = pathD('scene plane {\n  x: [-2, 2]\n  y: [-8, 8]\n  curve f = x^3\n}');
    expect((d.match(/M/g) ?? []).length).toBe(1);
  });
});

describe('circuit render (SSR smoke)', () => {
  const ir = compile(
    readFileSync(fileURLToPath(new URL('./fixtures/circuit.prism', import.meta.url)), 'utf8')
  );
  const html = renderToStaticMarkup(<Scene ir={ir} />);

  it('draws every part, the live reading and a tappable switch', () => {
    expect(html).toContain('<svg');
    expect(html).toContain('role="switch"');
    expect(html).toContain('aria-checked="true"');
    expect(html).toContain('>A<');
    expect(html).toContain('I = ');
  });

  it('colours wires by potential and emits no NaN coordinates', () => {
    expect(html).toContain('color-mix(in oklch, var(--scene-danger)');
    expect(html).not.toContain('NaN');
  });

  it('leaves a hidden lamp out of the drawing', () => {
    expect(html.match(/data-obj="L2"/g)).toBeNull();
  });

  it('keeps a lamp unlit, not black, while the battery is shorted', () => {
    const shorted = compile(`scene circuit {
  x: [-1, 5]
  y: [-1, 5]
  battery B = (0, 0) -> (0, 4) { emf: 6 }
  wire (0, 4) -> (4, 4)
  lamp L = (4, 4) -> (4, 0) { ohm: 2 }
  wire (4, 0) -> (0, 0)
  wire (0, 4) -> (0, 0)
}`);
    const out = renderToStaticMarkup(<Scene ir={shorted} />);
    expect(out).not.toContain('NaN');
  });
});

describe('space3 render (SSR smoke)', () => {
  const ir = compile(`scene space3 {
  x: [-4, 4]
  y: [-4, 4]
  z: [-4, 4]
  param az = 55 { range: [0, 360], step: 5 }
  camera: [az, 26]
  point3 A = (3, 2, 2) { label: "A(3, 2, 2)", guides, color: accent }
  segment3 v = (0, 0, 0) -> (3, 2, 2) { arrow, color: primary }
  polygon3 base = [(0,0,0), (3,0,0), (3,2,0), (0,2,0)] { color: primary }
  plane3 p { normal: (0, 0, 1), through: (0, 0, 0), size: 2 }
  label3 at (0, 0, 3.4) = "top"
  slider az { label: "spin" }
}`);

  const html = renderToStaticMarkup(<Scene ir={ir} />);

  it('draws an svg with every 3d primitive in it', () => {
    expect(html).toContain('<svg');
    expect(html).toContain('circle');
    expect(html).toContain('polygon');
    expect(html).toContain('A(3, 2, 2)');
    expect(html).toContain('top');
  });

  it('labels all three axes', () => {
    for (const axis of ['>x<', '>y<', '>z<']) expect(html).toContain(axis);
  });

  it('emits no NaN coordinates', () => {
    expect(html).not.toContain('NaN');
  });

  it('keeps 3d text left to right even inside an rtl page', () => {
    expect(html).toContain('direction="ltr"');
  });

  it('sets a tex label3 as math, not as its source', () => {
    const tex = renderToStaticMarkup(
      <Scene
        ir={compile(`scene space3 {
  x: [-4, 4]
  y: [-4, 4]
  z: [-4, 4]
  label3 at (1, 0, 0) = "\\hat i" { tex }
}`)}
      />
    );
    expect(tex).toContain('katex');
    expect(tex).not.toMatch(/<text[^>]*>\\hat i<\/text>/);
    expect(tex).not.toContain('NaN');
  });

  it('survives a camera that evaluates to nonsense', () => {
    const bad = compile(`scene space3 {
  x: [-1, 1]
  y: [-1, 1]
  z: [-1, 1]
  camera: [0/0, 0/0]
  point3 A = (1, 1, 1)
}`);
    const out = renderToStaticMarkup(<Scene ir={bad} />);
    expect(out).toContain('<svg');
    expect(out).not.toContain('NaN');
  });

  it('holds a reveal block back until the answer is checked', () => {
    const withReveal = compile(`scene space3 {
  x: [-1, 1]
  y: [-1, 1]
  z: [-1, 1]
  point3 A = (1, 1, 1) { label: "shown" }
  reveal {
    label3 at (0, 0, 1) = "hidden until checked"
  }
}`);
    expect(renderToStaticMarkup(<Scene ir={withReveal} />)).not.toContain('hidden until checked');
    expect(renderToStaticMarkup(<Scene ir={withReveal} revealed />)).toContain(
      'hidden until checked'
    );
  });
});

describe('numbered space3 axes (SSR)', () => {
  const box = (camera: string, grid = true, domain = '[0, 5]') =>
    compile(`scene space3 {
  x: ${domain}
  y: ${domain}
  z: ${domain}
  camera: ${camera}
${grid ? '  grid\n' : ''}  point3 A = (2, 3, 1)
}`);
  const texts = (html: string) =>
    [...html.matchAll(/<text x="([^"]+)" y="([^"]+)"[^>]*>([^<]*)<\/text>/g)].map((m) => ({
      x: Number(m[1]),
      y: Number(m[2]),
      text: m[3].replace(/[⁦-⁩]/g, ''),
    }));
  const numbers = (html: string) => texts(html).filter((t) => /^-?[\d٠-٩]+$/.test(t.text));

  it('numbers the unit marks on all three axes', () => {
    const shown = numbers(renderToStaticMarkup(<Scene ir={box('[55, 26]')} />)).map((t) => t.text);
    for (const n of ['1', '2', '3', '4']) expect(shown.filter((s) => s === n)).toHaveLength(3);
  });

  it('draws no numbers without grid', () => {
    expect(numbers(renderToStaticMarkup(<Scene ir={box('[55, 26]', false)} />))).toEqual([]);
  });

  it.each([
    ['[55, 26]', '[0, 5]'],
    ['[140, 40]', '[0, 5]'],
    ['[300, 12]', '[0, 5]'],
    ['[20, 70]', '[0, 5]'],
    ['[20, 70]', '[-5, 5.5]'],
    ['[230, 30]', '[-5, 5.5]'],
  ])('keeps every number clear of the axis letters from %s over %s', (camera, domain) => {
    const html = renderToStaticMarkup(<Scene ir={box(camera, true, domain)} />);
    const letters = texts(html).filter((t) => ['x', 'y', 'z'].includes(t.text));
    expect(letters).toHaveLength(3);
    const shown = numbers(html);
    expect(shown.length).toBeGreaterThan(0);
    for (const n of shown)
      for (const l of letters) expect(Math.hypot(n.x - l.x, n.y - l.y)).toBeGreaterThan(16);
  });

  it('writes Arabic-Indic digits under the ar notation', () => {
    const html = renderToStaticMarkup(
      <MathNotationProvider notation="ar">
        <Scene ir={box('[55, 26]')} />
      </MathNotationProvider>
    );
    const shown = numbers(html).map((t) => t.text);
    expect(shown).toContain('٢');
    expect(shown.some((s) => /\d/.test(s))).toBe(false);
  });
});

describe('space3 angle arcs and fixed readouts (SSR)', () => {
  const ir = compile(`scene space3 {
  x: [0, 3]
  y: [0, 3]
  z: [0, 3]
  param az = 40 { range: [0, 360], step: 5 }
  param h = 2 { range: [0, 3] }
  camera: [az, 20]
  segment3 cable = (0, 0, 0) -> (2, 2, h) { arrow }
  arc3 tx = [(1, 0, 0), (0, 0, 0), (2, 2, h)] { r: 0.8, label: "\\theta_x", color: accent }
  label3 rx at (0.05, 0.1) = "readout \${h}" { fixed }
  label3 at (2, 2, 2.4) = "tip"
  slider az { label: "spin" }
}`);
  const draw = (initial: Record<string, number>) =>
    renderToStaticMarkup(<Scene ir={ir} initial={initial} />);
  const arcPath = (html: string) => html.match(/<path d="([^"]+)"/)?.[1];
  const textAt = (html: string, text: string) =>
    html.match(new RegExp(`<text x="([^"]+)" y="([^"]+)"[^>]*>${text}`))?.slice(1, 3);

  it('draws the arc as a path and sets its label as math', () => {
    const html = draw({ az: 40 });
    expect(arcPath(html)).toMatch(/^M [\d.]+ [\d.]+( L [\d.]+ [\d.]+)+$/);
    expect(html).toContain('katex');
    expect(html).not.toContain('NaN');
  });

  it('turns the arc with the camera', () => {
    expect(arcPath(draw({ az: 40 }))).not.toBe(arcPath(draw({ az: 130 })));
  });

  it('follows the arm it is drawn to', () => {
    expect(arcPath(draw({ h: 2 }))).not.toBe(arcPath(draw({ h: 0.5 })));
  });

  it('keeps a fixed label where it is while the figure spins', () => {
    const before = textAt(draw({ az: 40 }), 'readout');
    expect(before).toBeDefined();
    expect(textAt(draw({ az: 130 }), 'readout')).toEqual(before);
    expect(textAt(draw({ az: 40 }), 'tip')).not.toEqual(textAt(draw({ az: 130 }), 'tip'));
  });

  it('puts a fixed label at its fraction of the frame', () => {
    const [x, y] = textAt(draw({}), 'readout')!.map(Number);
    expect(x).toBeCloseTo(0.05 * 640, 3);
    expect(y).toBeCloseTo(0.1 * 460, 3);
  });

  it('keeps the readout live', () => {
    expect(draw({ h: 2 })).toContain('readout 2');
    expect(draw({ h: 1.5 })).toContain('readout 1.5');
  });

  it('draws a square corner for right', () => {
    const html = renderToStaticMarkup(
      <Scene
        ir={compile(`scene space3 {
  x: [0, 3]
  y: [0, 3]
  z: [0, 3]
  arc3 c = [(1, 0, 0), (0, 0, 0), (0, 0, 1)] { right }
}`)}
      />
    );
    expect(arcPath(html)).toMatch(/^M [\d.]+ [\d.]+ L [\d.]+ [\d.]+ L [\d.]+ [\d.]+$/);
  });

  it('draws nothing when an arm collapses at runtime', () => {
    const html = draw({ h: 0 });
    expect(html).not.toContain('NaN');
    const flat = renderToStaticMarkup(
      <Scene
        ir={compile(`scene space3 {
  x: [0, 3]
  y: [0, 3]
  z: [0, 3]
  param k = 0 { range: [0, 2] }
  arc3 t = [(1, 0, 0), (0, 0, 0), (k, 0, 0)]
}`)}
      />
    );
    expect(arcPath(flat)).toBeUndefined();
    expect(flat).not.toContain('NaN');
  });
});

describe('linked views render both panes under one state (SSR smoke)', () => {
  const slide = compileLesson(
    readFileSync(fileURLToPath(new URL('./fixtures/panes.prism', import.meta.url)), 'utf8')
  ).slides[0];
  const html = renderToStaticMarkup(<Scene ir={slide.scene!} pane={slide.pane} />);

  it('draws two diagrams, each announcing its own alt', () => {
    expect((html.match(/<svg/g) ?? []).length).toBeGreaterThanOrEqual(2);
    expect(html).toContain('a panel on the floor with edges a and b');
    expect(html).toContain('the same floor seen from above');
  });

  it('renders the controls of both scenes once, in one strip', () => {
    expect(html.match(/type="range"/g)).toHaveLength(1);
    expect(html).toContain('show a × b');
  });

  it('evaluates the second pane against the shared state', () => {
    expect(html).toMatch(/area 1\.27/);
    expect(html).not.toContain('NaN');
  });

  it('stacks the panes until there is room to sit them side by side', () => {
    expect(html).toContain('@xl:grid-cols-2');
  });
});
