import React from 'react';
import { describe, it, expect } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { compile } from '@/engine/lang';
import { Scene } from '@/engine';

const ir = compile(`scene plane {
  x: [-4, 4]
  y: [-4, 4]
  group pair {
    point a = (1, 1)
    point b = (2, 2)
  } { at: (1, 0) }
  point solo = (3, 3)
  point other = (-3, -3)
  group spare { point c = (0, 3) }
  step "the pair" { indicate: pair }
  step "only the pair" { focus: [pair] }
  step "ring it" { surround: pair }
}`);

const node = (container: HTMLElement, id: string) => container.querySelector(`[data-obj="${id}"]`)!;
const attn = (container: HTMLElement, id: string) =>
  node(container, id).getAttribute('data-attention');

describe('a group in a step', () => {
  it('indicates every child of the group', () => {
    const { container } = render(<Scene ir={ir} />);
    expect(attn(container, 'a')).toBe('indicate');
    expect(attn(container, 'b')).toBe('indicate');
    expect(attn(container, 'solo')).toBeNull();
    expect(node(container, 'a').getAttribute('data-group')).toBe('pair');
    expect(node(container, 'solo').hasAttribute('data-group')).toBe(false);
  });

  it('focuses the group, dimming everything outside it', () => {
    const { container } = render(<Scene ir={ir} />);
    fireEvent.click(screen.getByRole('button', { name: /play/i }));
    expect(attn(container, 'a')).toBeNull();
    expect(attn(container, 'b')).toBeNull();
    for (const id of ['solo', 'other', 'c']) expect(attn(container, id)).toBe('dim');
  });

  it('rings the group with one box', () => {
    const { container } = render(<Scene ir={ir} />);
    fireEvent.click(screen.getByRole('button', { name: /play/i }));
    fireEvent.click(screen.getByRole('button', { name: /play/i }));
    expect(container.querySelectorAll('rect[stroke-dasharray="6 5"]')).toHaveLength(1);
  });
});

describe('a group morph', () => {
  const mid = compile(`scene plane {
  x: [-4, 4]
  y: [-4, 4]
  param m = 0.25 { range: [0, 1] }
  group pair {
    point a = (1, 1)
    point b = (2, 2)
  } { at: (1, 0) }
  group spare { point c = (0, 3) }
  morph pair -> spare { by: m }
}`);

  it('fades the from side out and the to side in, and moves nothing', () => {
    const { container } = render(<Scene ir={mid} />);
    const opacity = (id: string) => Number(node(container, id).getAttribute('opacity'));
    expect(opacity('a')).toBeCloseTo(0.75, 9);
    expect(opacity('b')).toBeCloseTo(0.75, 9);
    expect(opacity('c')).toBeCloseTo(0.25, 9);
    expect(node(container, 'a').querySelector('circle')!.getAttribute('cx')).not.toBe(
      node(container, 'c').querySelector('circle')!.getAttribute('cx')
    );
  });
});

describe('a group in a 3D scene', () => {
  const ir3 = compile(`scene space3 {
  x: [-2, 2]
  y: [-2, 2]
  z: [-2, 2]
  group box {
    point3 a = (1, 1, 1)
    segment3 v = (0, 0, 0) -> (1, 0, 1)
  } { at: (0, 0, 0.5) }
  label3 c at (0, 0, 1.5) = "c"
  step "the box" { indicate: box }
  step "only the box" { focus: [box] }
}`);

  it('indicates and focuses every child', () => {
    const { container } = render(<Scene ir={ir3} />);
    expect(attn(container, 'a')).toBe('indicate');
    expect(attn(container, 'v')).toBe('indicate');
    expect(attn(container, 'c')).toBeNull();
    expect(node(container, 'v').getAttribute('data-group')).toBe('box');
    fireEvent.click(screen.getByRole('button', { name: /play/i }));
    expect(attn(container, 'a')).toBeNull();
    expect(attn(container, 'c')).toBe('dim');
  });
});
