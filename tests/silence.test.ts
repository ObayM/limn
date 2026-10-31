import { describe, it, expect } from 'vitest';
import { compile, compileLesson, CompileError } from '@/engine/lang';
import { CONSTS } from '@/engine/expr';
import { SPEC, propsOf, type PropSpec } from '@/engine/lang/spec';
import { wrapSnippet } from '@/components/prism/compileAny';

const FAMILIES = ['object', 'object3', 'annotation', 'circuit', 'control', 'state', 'timeline'];
const specs = SPEC.filter((s) => FAMILIES.includes(s.family) && s.example);

// a value of the wrong shape for each prop type; null means writing the bare name
const WRONG: Record<string, string | null> = {
  num: '"x"',
  expr: null,
  text: null,
  str: '5',
  color: '5',
  id: '5',
  flag: '"x"',
  pair: '5',
  triple: '(1, 2)',
  list: '5',
  dict: '5',
  enum: 'zzz',
};

const typeName = (p: PropSpec) => (typeof p.type === 'string' ? p.type : 'enum');

function lineOf(src: string, keyword: string): number {
  return src.split('\n').findIndex((l) => new RegExp(`^\\s*${keyword}\\b`).test(l)) + 1;
}

function edit(src: string, keyword: string, change: (line: string) => string): string {
  const lines = src.split('\n');
  const i = lineOf(src, keyword) - 1;
  lines[i] = change(lines[i]);
  return lines.join('\n');
}

function addProp(line: string, prop: string): string {
  if (/{\s*}\s*$/.test(line)) return line.replace(/{\s*}\s*$/, `{ ${prop} }`);
  return line.trimEnd().endsWith('}')
    ? line.replace(/\s*}\s*$/, `, ${prop} }`)
    : `${line} { ${prop} }`;
}

// cut `name: value` out of a props block, value running to the next comma or brace at depth 0
function dropProp(line: string, name: string): string {
  const at = line.search(new RegExp(`\\b${name}:`));
  if (at < 0) return line;
  let depth = 0;
  let end = at;
  let quoted = false;
  for (; end < line.length; end++) {
    const c = line[end];
    if (c === '"') quoted = !quoted;
    if (quoted) continue;
    if ('([{'.includes(c)) depth++;
    else if (')]}'.includes(c)) {
      if (depth === 0) break;
      depth--;
    } else if (c === ',' && depth === 0) {
      end++;
      break;
    }
  }
  return (line.slice(0, at) + line.slice(end)).replace(/,\s*}/, ' }').replace(/{\s*,/, '{');
}

function failure(src: string): CompileError | null {
  try {
    compileLesson(src);
    return null;
  } catch (e) {
    if (e instanceof CompileError) return e;
    throw e;
  }
}

function refusedAt(snippet: string, keyword: string, mention?: string) {
  const src = wrapSnippet(snippet);
  const err = failure(src);
  expect(err, 'compiled without a word').not.toBeNull();
  expect(err!.line, err!.message).toBe(lineOf(src, keyword));
  if (mention) expect(err!.message).toContain(mention);
}

describe('the compiler refuses instead of going quiet', () => {
  it('starts from examples that compile', () => {
    for (const s of specs)
      expect(failure(wrapSnippet(s.example!))?.message, s.keyword).toBeUndefined();
  });

  for (const s of specs.filter((s) => propsOf(s).length)) {
    describe(s.keyword, () => {
      it('refuses a prop it does not have, on its own line', () => {
        refusedAt(
          edit(s.example!, s.keyword, (l) => addProp(l, 'zzz: 1')),
          s.keyword,
          'zzz'
        );
      });

      for (const p of propsOf(s)) {
        const wrong = WRONG[typeName(p)];
        it(`refuses ${p.name}: of the wrong type`, () => {
          const written = wrong === null ? p.name : `${p.name}: ${wrong}`;
          const stripped = edit(s.example!, s.keyword, (l) => dropProp(l, p.name));
          refusedAt(
            edit(stripped, s.keyword, (l) => addProp(l, written)),
            s.keyword,
            p.name
          );
        });
      }

      for (const p of propsOf(s).filter((p) => p.required)) {
        it(`refuses a ${s.keyword} without ${p.name}:`, () => {
          refusedAt(
            edit(s.example!, s.keyword, (l) => dropProp(l, p.name)),
            s.keyword,
            p.name
          );
        });
      }
    });
  }

  const SCENE = (body: string) => `scene plane {\n  x: [-5, 5]\n  y: [-5, 5]\n${body}\n}`;

  for (const s of specs) {
    it(`refuses a ${s.keyword} written straight in a slide, outside a scene`, () => {
      const stmt = s.example!.split('\n')[lineOf(s.example!, s.keyword) - 1].trim();
      const src = `lesson "t" {\n  slide "s" {\n    id: "s"\n    ${stmt}\n  }\n}`;
      expect(failure(src)?.line).toBe(4);
    });
  }

  const slideOnly = SPEC.filter((s) => s.family === 'exercise' || s.family === 'body').filter(
    (s) => /^[a-z]+$/.test(s.keyword) && s.keyword !== 'scene'
  );
  for (const s of slideOnly) {
    it(`refuses a ${s.keyword} inside a scene`, () => {
      expect(() => compile(SCENE(`  ${s.keyword} "x" { }`))).toThrow(/line 4/);
    });
  }

  const DECLARES: Record<string, (name: string) => string> = {
    param: (n) => `  param ${n} = 1 { range: [0, 2] }`,
    bool: (n) => `  bool ${n} = true`,
    choice: (n) => `  choice ${n} = "a" { options: ["a", "b"] }`,
    repeat: (n) =>
      `  param k = 2 { range: [0, 3] }\n  repeat ${n} in range(0, k) {\n    point P = (${n}, 0)\n  }`,
  };
  for (const [keyword, decl] of Object.entries(DECLARES)) {
    for (const name of Object.keys(CONSTS)) {
      it(`refuses a ${keyword} named ${name}, which the built-in constant would hide`, () => {
        expect(() => compile(SCENE(decl(name)))).toThrow(new RegExp(`"${name}" is the built-in`));
      });
    }
  }
});
