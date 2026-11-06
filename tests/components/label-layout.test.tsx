import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render } from '@testing-library/react';
import { compile } from '@/engine/lang';
import { sceneSchema } from '@/engine/ir/schema';
import { Scene } from '@/engine';
import { planeCoords } from '@/engine/renderers/svg/coords';
import { layoutLabels } from '@/engine/renderers/svg/labelLayout';

const W = 640;
const H = 384;
const cx = planeCoords([0, 10], [0, 10], W, H);

const rect = (left: number, top: number, width: number, height: number) =>
  ({ left, top, width, height, right: left + width, bottom: top + height }) as DOMRect;

const boxes = (
  label: { left: number; top: number; width: number; height: number },
  inner = false
) =>
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
    if (this instanceof SVGSVGElement) return rect(0, 0, W, H);
    if (!this.hasAttribute('data-label') && !(inner && this.hasAttribute('data-label-box')))
      return rect(0, 0, 0, 0);
    const [dx, dy] = (
      /translate\((-?[\d.]+) (-?[\d.]+)\)/.exec(this.getAttribute('transform') ?? '') ?? [0, 0, 0]
    )
      .slice(1)
      .map(Number);
    const scale = Number(
      /scale\(([\d.]+)\)/.exec((this as HTMLElement).style?.transform ?? '')?.[1] ?? 1
    );
    return rect(label.left + dx, label.top + dy, label.width * scale, label.height);
  });

const scene = (body: string) =>
  sceneSchema.parse(compile(`scene plane {\n  x: [0, 10]\n  y: [0, 10]\n${body}\n}`));

const onTheLine = { left: cx.toX(2), top: cx.toY(5) - 12, width: 40, height: 16 };

describe('laying labels out on a live scene', () => {
  it('moves a label off the curve it was written on', () => {
    boxes(onTheLine);
    const { container } = render(<Scene ir={scene('  curve f = 5\n  label at (2, 5) = "here"')} />);
    const label = container.querySelector('text[data-label]')!;
    expect(label.getAttribute('transform')).toBe('translate(0 -8)');
  });

  it('keeps a moved label where it went while that spot stays clear', () => {
    const at = { ...onTheLine, top: cx.toY(5) - 6 };
    boxes(at);
    const { container } = render(<Scene ir={scene('  curve f = 5\n  label at (2, 5) = "here"')} />);
    const label = container.querySelector('text[data-label]')!;
    expect(label.getAttribute('transform')).toBe('translate(0 12)');
    at.top = cx.toY(5) - 9;
    layoutLabels(container.querySelector('svg')!, W, H);
    expect(label.getAttribute('transform')).toBe('translate(0 12)');
    at.top = cx.toY(5) - 12;
    layoutLabels(container.querySelector('svg')!, W, H);
    expect(label.getAttribute('transform')).toBe('translate(0 -8)');
  });

  it('leaves a label alone when the curve near it is only a ghost', () => {
    boxes(onTheLine);
    const { container } = render(
      <Scene
        ir={scene('  param a = 1\n  curve f = a { ghost: { a: [5] } }\n  label at (2, 5) = "here"')}
      />
    );
    expect(container.querySelector('[data-ghost] [data-curve]')).toBeTruthy();
    expect(container.querySelector('text[data-label]')!.getAttribute('transform')).toBeNull();
  });
});

describe('a tex label wider than the frame', () => {
  it('shrinks to the frame and keeps that scale when laid out again', () => {
    boxes({ left: 100, top: 100, width: 800, height: 24 }, true);
    const { container } = render(<Scene ir={scene('  label at (1, 5) = "x^2 + y^2" { tex }')} />);
    const inner = container.querySelector<HTMLElement>('[data-label-box]')!;
    expect(inner.style.transform).toMatch(/^scale\(0\.7/);
    const was = inner.style.transform;
    layoutLabels(container.querySelector('svg')!, W, H);
    expect(inner.style.transform).toBe(was);
  });

  it('is left at full size when it fits', () => {
    boxes({ left: 100, top: 100, width: 200, height: 24 }, true);
    const { container } = render(<Scene ir={scene('  label at (1, 5) = "x^2" { tex }')} />);
    expect(container.querySelector<HTMLElement>('[data-label-box]')!.style.transform).toBe('');
  });
});

describe('labels under focus', () => {
  it('dim with the object they name', () => {
    const { container } = render(
      <Scene
        ir={scene(
          '  curve f = x { label: "f" }\n  point p = (1, 1) { label: "P" }\n  curve g = 2*x\n  step "only g" { focus: [g] }'
        )}
      />
    );
    for (const id of ['f', 'p']) {
      const obj = container.querySelector(`[data-obj="${id}"]`)!;
      expect(obj.getAttribute('data-attention')).toBe('dim');
      expect(obj.querySelector('[data-label]')).toBeTruthy();
    }
    expect(container.querySelector('[data-obj="g"]')!.getAttribute('data-attention')).toBeNull();
  });
});
