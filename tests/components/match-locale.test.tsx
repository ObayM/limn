import React from 'react';
import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { compileLesson } from '@/engine/lang';
import { lessonSchema } from '@/engine/ir/lesson';
import MatchExercise from '@/components/lesson/exercises/MatchExercise';
import { LocaleProvider } from '@/components/i18n/LocaleProvider';
import ar from '@/lib/i18n/ar';

const slide = lessonSchema.parse(
  compileLesson(`lesson "L" {
  slide "s" {
    id: "s"
    match {
      ask "Pair them."
      pair "a" -> "1"
      pair "b" -> "2"
    }
  }
}`)
).slides[0];

describe('match exercise copy', () => {
  it('speaks the page language', () => {
    render(
      <LocaleProvider lang="ar">
        <MatchExercise
          slide={slide}
          value={null}
          checked={false}
          correct={false}
          onChange={() => {}}
        />
      </LocaleProvider>
    );
    expect(screen.getByText(ar['exercise.matchHelp'] as string)).toBeTruthy();
    expect(screen.getByText(ar['exercise.matchWith'] as string)).toBeTruthy();
    expect(screen.queryByText(/Tap one on the left/)).toBeNull();
  });
});
