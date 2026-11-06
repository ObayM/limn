import { describe, it, expect } from 'vitest';
import { PRISM_DOCS, toAIContext, topicsFor, contextFor } from '@/engine/lang/docs';
import { AI_TOPICS } from '@/engine/lang/docs/types';

const GRAMMAR_KEYWORDS = [
  // lesson level
  '>',
  'onwrong',
  'expect',
  // three dimensions
  'space3',
  // circuits
  'circuit',
];

describe('docs completeness', () => {
  const documented = new Set(PRISM_DOCS.sections.flatMap((s) => s.entries.map((e) => e.keyword)));

  for (const kw of GRAMMAR_KEYWORDS) {
    it(`documents "${kw}"`, () => {
      expect(documented.has(kw)).toBe(true);
    });
  }

  it('every entry has a syntax and description', () => {
    for (const s of PRISM_DOCS.sections) {
      for (const e of s.entries) {
        expect(e.syntax, `${s.id}/${e.keyword} syntax`).toBeTruthy();
        expect(e.description, `${s.id}/${e.keyword} description`).toBeTruthy();
      }
    }
  });
});

describe('toAIContext', () => {
  const ctx = toAIContext();

  it('leaves the video grammar out of the lesson prompt', () => {
    expect(ctx).not.toContain('## Videos');
    expect(ctx).not.toContain('### gas');
  });

  it('includes the lesson + exercise grammar so the model can author lessons', () => {
    expect(ctx).toContain('lesson');
    expect(ctx).toContain('slide');
    expect(ctx).toContain('quiz');
    expect(ctx).toContain('build');
  });

  it('tells the model to return only source', () => {
    expect(ctx).toContain('ONLY');
  });

  it('keeps the core under 45,000 characters and each topic under 20,000', () => {
    expect(ctx.length).toBeGreaterThan(1000);
    expect(ctx.length).toBeLessThanOrEqual(45_000);
    for (const topic of AI_TOPICS) {
      const extra = toAIContext({ topics: [topic] }).length - ctx.length;
      expect(extra, topic).toBeGreaterThan(0);
      expect(extra, topic).toBeLessThanOrEqual(20_000);
    }
  });

  it('carries every entry exactly once across the core and all topics', () => {
    const all = toAIContext({ topics: AI_TOPICS });
    for (const section of PRISM_DOCS.sections.filter((s) => s.ai !== false))
      for (const entry of section.entries)
        expect(all.split(`\n### ${entry.keyword}\n`).length - 1, entry.keyword).toBe(1);
  });

  it('leaves a topic out until it is asked for', () => {
    expect(ctx).not.toContain('### point3');
    expect(ctx).not.toContain('### battery');
    expect(ctx).not.toContain('# COOKBOOK');
    expect(toAIContext({ topics: ['space3'] })).toContain('### point3');
  });
});

describe('topicsFor', () => {
  it('picks a topic from a keyword it documents', () => {
    expect(topicsFor('scene space3 {\n  point3 P = (1, 1, 1)\n}')).toContain('space3');
    expect(topicsFor('a battery and two lamps in series')).toContain('circuit');
    expect(topicsFor('a probe at the neutral point')).toContain('magnet');
    expect(topicsFor('scene magnet {\n  wire W = (0, 0) { I: 1, flow: out }\n}')).toContain(
      'magnet'
    );
    expect(topicsFor('hotspot { ask "tap the vertex" }')).toContain('exercises-advanced');
    expect(topicsFor('group man { point head = (0, 2) } { at: (d, 0) }')).toContain('composition');
  });

  it('picks a topic from a plain word for it', () => {
    expect(topicsFor('the volume of a 3D box')).toContain('space3');
    expect(topicsFor('شدة التيار في الدائرة')).toContain('circuit');
    expect(topicsFor('the field of a bar magnet')).toContain('magnet');
    expect(topicsFor('المجال المغناطيسي لسلك')).toContain('magnet');
    expect(topicsFor('magnetic flux through a loop')).toContain('magnet');
    expect(topicsFor('line 4: point needs a name')).toContain('errors');
  });

  it('splits chemistry into atoms and organic', () => {
    const base = toAIContext().length;
    for (const topic of ['atoms', 'organic'] as const) {
      const extra = toAIContext({ topics: [topic] }).length - base;
      expect(extra, topic).toBeGreaterThan(3_000);
      expect(extra, topic).toBeLessThanOrEqual(17_000);
    }
    expect(toAIContext({ topics: ['atoms'] })).toContain('### orbitals');
    expect(toAIContext({ topics: ['atoms'] })).not.toContain('### molecule');
    expect(toAIContext({ topics: ['organic'] })).toContain('### molecule');
    expect(toAIContext({ topics: ['organic'] })).not.toContain('### ptable');
  });

  it('picks atoms for orbitals and organic for smiles or reactions', () => {
    expect(topicsFor('the orbitals of iron')).toEqual(['atoms']);
    expect(topicsFor('draw this from its smiles')).toEqual(['organic']);
    expect(topicsFor('a reaction of ethene and bromine')).toContain('organic');
    expect(topicsFor('a reaction of ethene and bromine')).not.toContain('atoms');
  });

  it('adds nothing for a plain request', () => {
    expect(topicsFor('the derivative of x squared')).toEqual([]);
  });

  it('gives a lesson the cookbook and a scene only what it names', () => {
    expect(contextFor('lesson', 'limits')).toContain('# COOKBOOK');
    expect(contextFor('scene', 'limits')).not.toContain('# COOKBOOK');
    expect(contextFor('scene', 'a circuit with a lamp')).toContain('### lamp');
    expect(contextFor('scene', 'a magnet and its flux lines')).toContain('### scene magnet');
    expect(contextFor('scene', 'a circuit with a lamp')).not.toContain('### scene magnet');
  });
});
