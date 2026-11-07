import React from 'react';
import { describe, it, expect } from 'vitest';
import { render } from '@testing-library/react';
import { compileLesson } from '@/engine/lang';
import { lessonSchema } from '@/engine/ir/lesson';
import BuildExercise from '@/components/lesson/exercises/BuildExercise';
import { LocaleProvider } from '@/components/i18n/LocaleProvider';
import { MathNotationProvider, type MathNotation } from '@/engine/artex/context';

const slideWith = (template: string) =>
  lessonSchema.parse(
    compileLesson(`lesson "L" {
  slide "s" {
    id: "s"
    build {
      ask "Complete it."
      template: "${template}"
      bank: ["$2$", "$3$"]
      answer: ["$2$", "$3$"]
    }
  }
}`)
  ).slides[0];

const templateDir = (template: string, notation: MathNotation) => {
  const { container } = render(
    <LocaleProvider lang="ar">
      <MathNotationProvider notation={notation}>
        <BuildExercise
          slide={slideWith(template)}
          value={[]}
          checked={false}
          correct={null}
          onChange={() => {}}
        />
      </MathNotationProvider>
    </LocaleProvider>
  );
  return container.querySelector('.flex-wrap')?.getAttribute('dir') ?? null;
};

describe('a build template on an arabic page', () => {
  it('lays a latin equation out left to right', () => {
    expect(
      templateDir('$\\\\mathrm{Na_2CO_3}$ + ___ $\\\\to$ ___ + $\\\\mathrm{CO_2}$', 'latin')
    ).toBe('ltr');
  });

  it('keeps an arabic sentence right to left', () => {
    expect(templateDir('ذرة الكلور فيها ___ إلكترون و ___ بروتون', 'latin')).toBeNull();
  });

  it('keeps arabic math right to left, since artex writes it that way', () => {
    expect(templateDir('$y =$ ___ $+$ ___', 'ar')).toBeNull();
  });
});
