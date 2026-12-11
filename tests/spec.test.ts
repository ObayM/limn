import { describe, it, expect } from 'vitest';
import type { z } from 'zod';
import { SPEC, docEntry, propsOf } from '@/engine/lang/spec';
import { LIMN_DOCS } from '@/engine/lang/docs';
import { sceneSchema } from '@/engine/ir/schema';
import { compileAny } from '@/components/limn/compileAny';

const fieldsBy = (options: z.ZodObject[], key: string) =>
  new Map(options.map((o) => [(o.shape[key] as z.ZodLiteral<string>).value, Object.keys(o.shape)]));
const irObjects = fieldsBy(sceneSchema.shape.objects.element.options as z.ZodObject[], 'type');
const irState = fieldsBy(sceneSchema.shape.state.valueType.options as z.ZodObject[], 'type');
const irStep = Object.keys(sceneSchema.shape.timeline.unwrap().element.shape);
const irControls = fieldsBy(
  sceneSchema.shape.controls.unwrap().element.options as z.ZodObject[],
  'as'
);

// these families' fields are checked by the parser, each with its own message
const PARSER_CHECKED = new Set(['exercise', 'body', 'lesson', 'video']);

function withProp(example: string, spec: { keyword: string; syntax: string }, prop: string) {
  const lines = example.split('\n');
  const lead = spec.syntax.startsWith('<id> ->') ? '\\w+ -> ' : `${spec.keyword}\\b`;
  const i = lines.findIndex((l) => new RegExp(`^\\s*${lead}`).test(l));
  const line = lines[i];
  lines[i] = line.trimEnd().endsWith('}')
    ? line.replace(/\s*}\s*$/, `, ${prop} }`)
    : `${line} { ${prop} }`;
  return lines.join('\n');
}

describe('the spec', () => {
  it('names every construct once', () => {
    const keywords = SPEC.map((s) => s.keyword);
    expect(new Set(keywords).size).toBe(keywords.length);
  });

  for (const spec of SPEC) {
    describe(spec.keyword, () => {
      it('is in the docs as the spec says', () => {
        const entries = LIMN_DOCS.sections.flatMap((s) => s.entries);
        expect(entries.find((e) => e.keyword === spec.keyword)).toEqual(docEntry(spec));
      });

      if (spec.ir) {
        it('lands every prop in a field the IR schema has', () => {
          const fields =
            spec.family === 'timeline'
              ? irStep
              : (spec.family === 'control'
                  ? irControls
                  : spec.family === 'state'
                    ? irState
                    : irObjects
                ).get(spec.ir!);
          expect(fields, `no ${spec.ir} object in the IR schema`).toBeDefined();
          for (const p of propsOf(spec)) {
            if (p.ir === false) continue;
            expect(fields, `${spec.keyword}.${p.name}`).toContain(p.ir ?? p.name);
          }
        });
      }

      if (spec.example) {
        it('refuses a prop it does not have', () => {
          const { error } = compileAny(withProp(spec.example!, spec, 'zzz: 1'));
          if (propsOf(spec).length && !PARSER_CHECKED.has(spec.family))
            expect(error).toContain(`${spec.keyword} has no "zzz" property`);
          else expect(error).toBeTruthy();
        });
      }
    });
  }
});
