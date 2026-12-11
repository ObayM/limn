import { describe, it, expect } from 'vitest';
import { compile, compileLesson } from '@/engine/lang';
import { CompileError } from '@/engine/lang/errors';
import { evalExpr } from '@/engine/expr';

const flow = (body: string, head = '') => `scene flow {\n${head}${body}\n}`;
const ir = (body: string, head?: string) => compile(flow(body, head)) as any;
const fails = (src: string) => {
  try {
    compile(src);
  } catch (e) {
    return e as CompileError;
  }
  throw new Error('compiled');
};
const error = (body: string, head?: string) => fails(flow(body, head)).message;

const ABC = 'box a = "First"\nbox b = "Second"\nbox c = "Third"';
const boxes = (out: any) => out.objects.filter((o: any) => o.id.endsWith('_box'));
const obj = (out: any, id: string) => out.objects.find((o: any) => o.id === id);
const scopeOf = (out: any, over: Record<string, unknown> = {}) => ({
  ...Object.fromEntries(Object.entries(out.state).map(([k, d]: any) => [k, d.init])),
  ...over,
});

function overlaps(out: any) {
  const rects = boxes(out);
  for (let i = 0; i < rects.length; i++)
    for (let j = i + 1; j < rects.length; j++) {
      const [p, q] = [rects[i], rects[j]];
      if (p.x < q.x + q.w && q.x < p.x + p.w && p.y < q.y + q.h && q.y < p.y + p.h)
        return `${p.id} and ${q.id}`;
    }
  return null;
}

function inside(out: any) {
  const [x0, x1] = out.space.xDomain;
  const [y0, y1] = out.space.yDomain;
  return boxes(out).every((r: any) => r.x >= x0 && r.x + r.w <= x1 && r.y >= y0 && r.y + r.h <= y1);
}

function crossings(out: any) {
  const hits: string[] = [];
  const segments = out.objects.filter((o: any) => /_[sc]\d+$/.test(o.id));
  for (const seg of segments) {
    const ends = seg.group[0].split('_').map((id: string) => `${id}_box`);
    for (const r of boxes(out)) {
      if (ends.includes(r.id)) continue;
      for (let t = 0; t <= 1; t += 0.02) {
        const x = seg.x1 + (seg.x2 - seg.x1) * t;
        const y = seg.y1 + (seg.y2 - seg.y1) * t;
        if (x > r.x + 1 && x < r.x + r.w - 1 && y > r.y + 1 && y < r.y + r.h - 1) {
          hits.push(`${seg.id} through ${r.id}`);
          break;
        }
      }
    }
  }
  return hits;
}

const LONG = 'box a = "Vessel wall is injured"\nbox b = "Collagen is exposed"\nbox c = "Platelets stick to the wall"\nbox d = "Platelets release ADP"\nbox e = "More platelets gather: a plug"\nbox f = "Tissue factor starts the cascade"\nbox g = "Prothrombin becomes thrombin"\nbox h = "Fibrinogen becomes fibrin"\nbox i = "Fibrin mesh traps red cells"\nbox j = "A stable clot"\na -> b -> c -> d -> e -> f -> g -> h -> i -> j';

const RH = `bool given = false
box mum = "Rh− mother, Rh+ baby"
box mix = "Baby's red cells reach her blood at birth"
box anti = "She makes anti-D antibodies"
box cross = "Next Rh+ baby: antibodies cross the placenta"
box lysis = "The baby's red cells break down"
box anemia = "Anaemia, heart failure, hydrops"
box bili = "Bilirubin rises: jaundice"
mum -> mix
mix -> anti { cut: given, label: "anti-D within 72 h" }
anti -> cross -> lysis -> anemia
lysis -> bili`;

describe('scene flow', () => {
  it('lowers to a plane of rects, labels and arrows that sizes itself', () => {
    const out = ir(`${ABC}\na -> b -> c`);
    expect(out.space).toMatchObject({ type: 'plane', aspect: 'equal', axes: false });
    expect(boxes(out).map((r: any) => r.id)).toEqual(['a_box', 'b_box', 'c_box']);
    expect(obj(out, 'a_t0')).toMatchObject({ type: 'label', text: 'First', anchor: 'middle' });
    expect(obj(out, 'b_c_s0')).toMatchObject({ type: 'vector', group: ['b_c'] });
    expect(inside(out)).toBe(true);
  });

  it('runs top to bottom by default and left to right with direction: right', () => {
    const down = ir(`${ABC}\na -> b -> c`);
    const [a, b] = boxes(down);
    expect(a.x).toBe(b.x);
    expect(a.y).toBeGreaterThan(b.y);
    const right = ir(`${ABC}\na -> b -> c`, 'direction: right\n');
    const [p, q] = boxes(right);
    expect(p.y).toBe(q.y);
    expect(p.x).toBeLessThan(q.x);
  });

  it('gives every box the same size', () => {
    const out = ir(RH);
    const sizes = new Set(boxes(out).map((r: any) => `${r.w}x${r.h}`));
    expect(sizes.size).toBe(1);
  });

  it.each([
    ['a chain', RH],
    [
      'a cycle',
      'box a = "Glucose rises"\nbox b = "Insulin out"\nbox c = "Cells take it up"\nbox d = "Glucose falls"\nbox e = "Glucagon out"\nbox f = "Liver releases glucose"\na -> b -> c -> d -> e -> f -> a',
    ],
    [
      'a tree',
      'box m = "Methods"\nbox h = "Hormonal"\nbox b = "Barrier"\nbox n = "Natural"\nbox p = "Pill"\nbox i = "Injection"\nbox c = "Condom"\nbox d = "Diaphragm"\nbox k = "Calendar"\nm -> h\nm -> b\nm -> n\nh -> p\nh -> i\nb -> c\nb -> d\nn -> k',
    ],
    [
      'a web with a loop back',
      'box a = "Atony"\nbox r = "Retained placenta"\nbox o = "Vessels stay open"\nbox b = "Bleeding"\nbox s = "Shock"\nbox c = "Clotting factors used up"\na -> o\nr -> o\no -> b -> s\nb -> c -> b',
    ],
  ])('lays out %s with no box on another, inside the scene', (_, body) => {
    const out = ir(body);
    expect(overlaps(out)).toBeNull();
    expect(inside(out)).toBe(true);
  });

  it.each([
    ['down', ''],
    ['right', 'direction: right\n'],
  ])('wraps a long chain %s into a snake with short turns', (_, head) => {
    const out = ir(LONG, head);
    const arrows = out.objects.filter((o: any) => o.type === 'vector');
    expect(arrows.every((a: any) => a.x1 === a.x2 || a.y1 === a.y2)).toBe(true);
    const [w, h] = [boxes(out)[0].w, boxes(out)[0].h];
    expect(arrows.every((a: any) => Math.hypot(a.x2 - a.x1, a.y2 - a.y1) < Math.max(w, h))).toBe(true);
    expect(new Set(boxes(out).map((r: any) => r.x)).size).toBeGreaterThan(1);
    expect(new Set(boxes(out).map((r: any) => r.y)).size).toBeGreaterThan(1);
    expect(overlaps(out)).toBeNull();
    expect(inside(out)).toBe(true);
  });

  it('takes a turn around a box in its way', () => {
    const out = ir(
      'box a = "Strep throat"\nbox b = "Antibodies are made against the bacteria"\nbox c = "They also bind heart proteins"\nbox d = "Rheumatic fever"\nbox e = "Valves scar"\nbox f = "Mitral stenosis"\nbox g = "Joint pain"\nbox h = "Heart failure"\na -> b -> c -> d -> e -> f -> h\nd -> g'
    );
    expect(crossings(out)).toEqual([]);
    expect(inside(out)).toBe(true);
  });

  it('accepts --> as an arrow', () => {
    expect(obj(ir(`${ABC}\na --> b --> c`), 'a_b_s0')).toBeDefined();
  });

  it('labels an arrow and names its parts after its ends', () => {
    const out = ir(`${ABC}\na -> b { label: "makes" }\nb -> c`);
    expect(obj(out, 'a_b_label')).toMatchObject({ text: 'makes', group: ['a_b'] });
    expect(obj(out, 'a_b_hit')).toMatchObject({ type: 'rect', alpha: 0, group: ['a_b'] });
  });

  it('draws an empty box dashed, with no text', () => {
    const out = ir('box a = "Cause"\nbox b = ?\na -> b');
    expect(obj(out, 'b_box').style).toBe('dashed');
    expect(obj(out, 'b_t0')).toBeUndefined();
  });

  it('draws a $...$ box as one formula', () => {
    const out = ir('box a = "$E = mc^2$"\nbox b = "Energy"\na -> b');
    expect(obj(out, 'a_t0')).toMatchObject({ tex: true, text: '$E = mc^2$' });
  });

  describe('cut:', () => {
    it('dashes the arrow and fades every box it no longer reaches', () => {
      const out = ir(RH);
      const live = scopeOf(out);
      const cut = scopeOf(out, { given: true });
      const alpha = (id: string, scope: any) => {
        const a = obj(out, `${id}_box`).alpha;
        return a === undefined ? 1 : evalExpr(a, scope);
      };
      expect(alpha('mum', cut)).toBe(1);
      expect(alpha('mix', cut)).toBe(1);
      for (const id of ['anti', 'cross', 'lysis', 'anemia', 'bili']) {
        expect(alpha(id, live)).toBe(1);
        expect(alpha(id, cut)).toBeCloseTo(0.3);
      }
      expect(evalExpr(obj(out, 'mix_anti_s0').visibleIf, cut)).toBe(false);
      expect(obj(out, 'mix_anti_c0')).toMatchObject({ style: 'dashed' });
      expect(evalExpr(obj(out, 'mix_anti_c0').visibleIf, cut)).toBe(true);
    });

    it('keeps a box lit while any live arrow reaches it', () => {
      const out = ir(
        'bool x = false\nbox a = "A"\nbox b = "B"\nbox c = "C"\na -> c { cut: x }\nb -> c'
      );
      expect(obj(out, 'c_box').alpha).toBeUndefined();
    });

    it('with needs: all, fades a box once any arrow in is cut', () => {
      const out = ir(
        'bool x = false\nbox a = "A"\nbox b = "B"\nbox c = "C" { needs: all }\na -> c { cut: x }\nb -> c'
      );
      expect(evalExpr(obj(out, 'c_box').alpha, scopeOf(out, { x: true }))).toBeCloseTo(0.3);
      expect(evalExpr(obj(out, 'c_box').alpha, scopeOf(out))).toBe(1);
    });

    it('in a loop with no way in, fades only the cut arrow', () => {
      const out = ir(
        'bool x = false\nbox a = "A"\nbox b = "B"\nbox c = "C"\na -> b { cut: x }\nb -> c -> a'
      );
      expect(boxes(out).every((r: any) => r.alpha === undefined)).toBe(true);
    });
  });

  describe('as parts', () => {
    it('names boxes and arrows for step focus and add', () => {
      const out = ir(
        `${ABC}\na -> b -> c\nstep "one" { add: [a] }\nstep "two" { add: [b], focus: [a_b] }`
      );
      expect(out.timeline[1].focus).toEqual(['a_b']);
    });

    it('is a hotspot target, a box or an arrow', () => {
      const src = (part: string) => `lesson "L" {
  slide "S" {
    id: "s"
    scene flow {
      ${ABC.replace(/\n/g, '\n      ')}
      a -> b -> c
    }
    hotspot {
      ask "Tap it"
      target part ${part}
    }
  }
}`;
      const box = compileLesson(src('b')).slides[0].exercise as any;
      expect(box.target).toMatchObject({ kind: 'rect' });
      const arrow = compileLesson(src('b_c')).slides[0].exercise as any;
      expect(arrow.target).toMatchObject({ kind: 'rect', w: 24, h: 24 });
    });
  });

  describe('errors an agent will make', () => {
    it('Mermaid', () => {
      expect(error('A[Rh− mother] --> B[antibodies]')).toContain('this is Mermaid');
      expect(error('A[mother] --> B[baby]')).toContain('this is Mermaid');
      expect(error('graph TD\nbox a = "A"')).toContain('this is Mermaid');
      expect(error('box a = "A"\nbox b = "B"\na -->|makes| b')).toContain('this is Mermaid');
    });

    it('node from a circuit', () => {
      expect(error('node a = "Mother"')).toContain(
        'node is a circuit part. In a flow a box is box a ='
      );
    });

    it('a typo in an arrow', () => {
      expect(error(`${ABC}\na -> bb`)).toContain(
        'a -> bb: there is no box "bb" — did you mean "b"?'
      );
    });

    it('a paragraph in a box', () => {
      expect(error(`box a = "${'x'.repeat(71)}"\nbox b = "B"\na -> b`)).toContain(
        'this box has 71 characters. A box holds a short phrase, at most 50'
      );
    });

    it('too many boxes', () => {
      const many = Array.from({ length: 13 }, (_, i) => `box b${i} = "Step ${i}"`).join('\n');
      const chain = Array.from({ length: 13 }, (_, i) => `b${i}`).join(' -> ');
      expect(error(`${many}\n${chain}`)).toContain(
        'this flow has 13 boxes. Past 12 nobody reads it'
      );
    });

    it('x: or y: copied from a plane', () => {
      expect(error(`${ABC}\na -> b -> c`, 'x: [-5, 5]\ny: [-5, 5]\n')).toContain(
        'a flow sizes itself, so it takes no x: or y:'
      );
    });

    it('layout: cycle on a chain', () => {
      expect(error(`${ABC}\na -> b -> c`, 'layout: cycle\n')).toContain(
        'layout: cycle needs one loop through every box; c has no arrow out. Leave layout out'
      );
    });

    it('layout: tree with two arrows into a box', () => {
      expect(error(`${ABC}\na -> c\nb -> c`, 'layout: tree\n')).toContain(
        'layout: tree needs at most one arrow into each box, and c has 2'
      );
    });

    it('the same arrow twice', () => {
      expect(error(`${ABC}\na -> b\nb -> c\na -> b { label: "x" }`)).toMatch(
        /a -> b is drawn twice \(lines \d+ and \d+\)\. Keep one and put both props on it/
      );
    });

    it('a box nothing touches', () => {
      expect(error(`${ABC}\nbox spare = "Spare"\na -> b -> c`)).toContain(
        'box spare has no arrows. Join it to the flow or drop it.'
      );
    });

    it('other things drawn in a flow', () => {
      expect(error(`${ABC}\na -> b -> c\npoint p = (1, 1)`)).toContain(
        'a flow draws only boxes and arrows, so it has no point'
      );
    });

    it('a box without = or quotes', () => {
      expect(error('box a "Mother"')).toContain('box a needs = and its text');
      expect(error('box a = Mother')).toContain("box a's text goes in quotes");
    });

    it('words and a formula in one box', () => {
      expect(error('box a = "Energy $E = mc^2$"\nbox b = "B"\na -> b')).toContain(
        'mixes words and a $...$ formula'
      );
    });

    it('boxes with no arrows, or one box', () => {
      expect(error(ABC)).toContain(
        'a flow needs arrows: after the boxes, join them by id, like a -> b'
      );
      expect(error('box a = "A"')).toContain('a flow needs at least two boxes joined by an arrow');
    });

    it('props on a bare box id', () => {
      expect(error(`${ABC}\na -> b -> c\nb { color: primary }`)).toContain(
        'props go on the line that makes the box: box b = "..." { color: primary }'
      );
    });

    it('the scene written as flow, a name or a title', () => {
      expect(fails('flow {\n  box a = "A"\n}').message).toContain('write scene flow { ... }');
      expect(fails('scene cellcycle {\n  box a = "A"\n}').message).toContain(
        '"cellcycle" isn\'t a scene type. The word after scene is the type, not a name'
      );
      expect(fails('scene "The cell cycle" {\n  box a = "A"\n}').message).toContain(
        'a scene has no title'
      );
    });

    it('settings on one line with commas', () => {
      expect(error(ABC, '  layout: chain, direction: right\n')).toContain(
        'scene settings go one per line, with no commas'
      );
    });

    it('statements after the closing brace', () => {
      expect(fails(`scene flow { layout: chain }\n${ABC}`).message).toContain(
        "this comes after the scene's closing }"
      );
    });

    it('a toggle with no bool', () => {
      expect(
        error(`${ABC}\na -> b { cut: given }\nb -> c\ntoggle given { label: "Give it" }`)
      ).toContain('Declare it first: bool given = false');
    });

    it('a label on a chain of arrows', () => {
      expect(error(`${ABC}\na -> b -> c { label: "x" }`)).toContain('label: names one arrow');
    });

    it('an arrow from a box to itself', () => {
      expect(error(`${ABC}\na -> b -> c\nc -> c`)).toContain('joins a box to itself');
    });

    it('needs: all on a box with one arrow in', () => {
      expect(error('box a = "A"\nbox b = "B" { needs: all }\na -> b')).toContain(
        'needs: all only matters on a box with two or more arrows in'
      );
    });

    it('an unknown layout', () => {
      expect(error(`${ABC}\na -> b -> c`, 'layout: circle\n')).toContain(
        'layout: takes auto, chain, tree, cycle, layered'
      );
    });
  });
});
