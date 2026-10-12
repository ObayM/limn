import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, it, expect } from 'vitest';
import { compile, compileLesson } from '@/engine/lang';
import { lessonSchema, slideProse } from '@/engine/ir/lesson';
import RichText from '@/components/lesson/RichText';

const SRC = `lesson "Speed" {
  role distance = accent
  role gap = primary

  slide "s" { id: "s"
    > The [distance]{distance} covered over the [gap]{gap} is $\\textcolor{distance}{d}$ over $\\textcolor{gap}{h}$.
    scene plane {
      x: [0, 2]
      y: [0, 4]
      param h = 1 { range: [0.1, 1], step: 0.1 }
      line leg = (1, 1) -> (1, 1 + h) { color: distance }
      label at (0.2, 3) = "$\\\\textcolor{gap}{h}$" { tex }
      slider h
    }
    goal "Shrink the [gap]{gap}" { when: h < 0.5 }
  }
}`;

const lesson = lessonSchema.parse(compileLesson(SRC));
const slide = lesson.slides[0];
const prose = slideProse(slide);

describe('colour roles', () => {
  it("rewrites prose spans and TeX colours to the role's colour", () => {
    expect(prose).toContain('[distance]{accent:distance}');
    expect(prose).toContain('\\textcolor{accent}{d}');
    expect(slide.goals![0].prompt).toBe('Shrink the [gap]{primary:gap}');
  });

  it('colours the scene object and remembers which role it plays', () => {
    const leg = slide.scene!.objects.find((o) => o.id === 'leg')!;
    expect(leg.color).toBe('accent');
    expect(leg.role).toBe('distance');
  });

  it('renders a span in the matching colour, tagged with its role', () => {
    const html = renderToStaticMarkup(<RichText>{prose}</RichText>);
    expect(html).toContain('data-role="distance"');
    expect(html).toContain('var(--color-accent-600)');
    expect(html).toContain('var(--scene-accent)');
  });

  it('refuses a span with a role nobody declared', () => {
    expect(() => compileLesson(SRC.replace('[gap]{gap} is', '[gap]{gapp} is'))).toThrow(
      /"gapp" is not a colour role or a colour.*did you mean "gap"/
    );
  });

  it('refuses a role that is not one of the palette colours', () => {
    expect(() => compileLesson(SRC.replace('role gap = primary', 'role gap = pink'))).toThrow(
      /the colour must be one of/
    );
  });

  it('lets a plain colour token through without a role', () => {
    const l = compileLesson(
      `lesson "L" {\n  slide "s" { id: "s"\n    > A [warm]{warning} word.\n    quiz {\n      ask "q"\n      * "a"\n      - "b"\n    }\n  }\n}`
    );
    expect(slideProse(l.slides[0])).toBe('A [warm]{warning} word.');
  });
});

const PHYSICS = `lesson "Current" {
  role drift = current

  slide "s" {
    id: "s"
    > The [current]{current} $\\textcolor{current}{I}$ is [charge]{charge} per second, the [drift]{drift} is slow, and this is still [warm]{warning}.
    scene plane {
      x: [0, 2]
      y: [0, 4]
      curve f = x { color: current }
      curve g = 2 * x { color: drift }
      curve h = 3 * x { color: warning }
    }
    quiz {
      ask "What sets the [voltage]{voltage}?"
      * "the [resistance]{resistance}"
      - "nothing"
    }
  }
}`;

describe('the built-in physics roles', () => {
  const physics = lessonSchema.parse(compileLesson(PHYSICS));
  const s = physics.slides[0];
  const text = slideProse(s);

  it('tags a quantity word with its role without any declaration', () => {
    expect(text).toContain('[current]{current:current}');
    expect(text).toContain('[charge]{charge:charge}');
    expect(text).toContain('\\textcolor{current}{I}');
    expect(s.exercise!.prompt).toBe('What sets the [voltage]{voltage:voltage}?');
    expect(s.exercise).toMatchObject({
      options: [{ text: 'the [resistance]{resistance:resistance}' }, { text: 'nothing' }],
    });
  });

  it('leaves a plain colour as a colour with no role', () => {
    expect(text).toContain('[warm]{warning}');
    const h = s.scene!.objects.find((o) => o.id === 'h')!;
    expect(h.color).toBe('warning');
    expect(h.role).toBeUndefined();
  });

  it('makes a scene object in a quantity colour play that role', () => {
    const f = s.scene!.objects.find((o) => o.id === 'f')!;
    expect(f.color).toBe('current');
    expect(f.role).toBe('current');
  });

  it('lets a lesson point its own role at a quantity colour', () => {
    expect(text).toContain('[drift]{current:drift}');
    const g = s.scene!.objects.find((o) => o.id === 'g')!;
    expect(g.color).toBe('current');
    expect(g.role).toBe('drift');
  });

  it('refuses a lesson that tries to redefine a quantity', () => {
    expect(() =>
      compileLesson(PHYSICS.replace('role drift = current', 'role current = accent'))
    ).toThrow(/role current: that name is already a colour/);
  });

  it('knows the quantities in a bare scene too', () => {
    const scene = compile(`scene plane {
      x: [0, 2]
      y: [0, 4]
      curve f = x { color: resistance }
    }`);
    expect(scene.objects[0]).toMatchObject({ color: 'resistance', role: 'resistance' });
  });

  it('renders the word in the quantity colour, hoverable, and the symbol to match', () => {
    const html = renderToStaticMarkup(<RichText>{text}</RichText>);
    expect(html).toContain('data-role="current"');
    expect(html).toContain('var(--text-color-current-600');
    expect(html).toContain('var(--text-color-charge-600');
    expect(html).toContain('var(--scene-current)');
    expect(html).not.toContain('{current');
  });
});
