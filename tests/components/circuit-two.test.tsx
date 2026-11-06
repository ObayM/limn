import React from 'react';
import { describe, it, expect } from 'vitest';
import { render } from '@testing-library/react';
import { compileLesson } from '@/engine/lang';
import { lessonSchema } from '@/engine/ir/lesson';
import { Scene } from '@/engine';

const circuit = (battery: string, ohm: number, emf: number) => `    scene circuit {
      x: [-1, 9]
      y: [-1, 5]
      battery ${battery} = (0, 0) -> (0, 4) { emf: ${emf} }
      ammeter A${battery} = (0, 4) -> (8, 4)
      resistor R${battery} = (8, 4) -> (8, 0) { ohm: ${ohm} }
      wire (8, 0) -> (0, 0)
    }`;

const slide = lessonSchema.parse(
  compileLesson(`lesson "L" {
  slide "S" {
${circuit('B1', 4, 12)}
${circuit('B2', 6, 6)}
  }
}`)
).slides[0];

describe('two circuits drawn side by side', () => {
  it('shows each ammeter its own circuit current', () => {
    const { container } = render(<Scene ir={slide.scene!} pane={slide.pane} />);
    const texts = [...container.querySelectorAll('text')].map((t) => t.textContent);
    expect(texts).toContain('3.00 A');
    expect(texts).toContain('1.00 A');
  });
});
