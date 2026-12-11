import React from 'react';
import { describe, it, expect } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { compile } from '@/engine/lang';
import { sceneSchema } from '@/engine/ir/schema';
import { Scene } from '@/engine/runtime/Scene';

const ir = () =>
  sceneSchema.parse(
    compile(
      'scene plane {\n' +
        '  x: [-4, 4]\n' +
        '  y: [-3, 3]\n' +
        '  step "first caption" { hint: "look at the left" }\n' +
        '  step "second caption"\n' +
        '}'
    )
  );

describe('a timeline step with a hint', () => {
  it('leaves only the next caption after Play', () => {
    render(<Scene ir={ir()} />);
    expect(screen.getByText('first caption')).toBeTruthy();

    fireEvent.click(screen.getByText('Play'));
    expect(screen.queryByText('first caption')).toBeNull();
    expect(screen.getByText('second caption')).toBeTruthy();
  });
});
