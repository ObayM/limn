import { describe, it, expect } from 'vitest';
import { compile } from '@/engine/lang';

const scene = (body: string) =>
  'scene plane {\n  x: [-4, 8]\n  y: [-3, 3]\n' +
  '  param a = 1 { range: [0, 5], step: 1 }\n' +
  '  bool on = true\n' +
  '  choice mode = "f" { options: ["f", "v"] }\n' +
  `${body}\n}`;

describe('a property the statement does not read', () => {
  it.each([
    ['slider a { show: on }', /slider has no "show" property/],
    ['slider a { lable: "speed" }', /slider has no "lable" property — did you mean "label"\?/],
    ['toggle on { step: 1 }', /toggle has no "step" property/],
    ['stepper a { min: 0 }', /stepper has no "min" property/],
    ['picker mode { options: ["f"] }', /picker has no "options" property/],
    ['button "go" { set: { a: 2 }, duration: 400 }', /button has no "duration" property/],
    ['step "one" { set: { a: 2 }, repeat: true }', /step has no "repeat" property/],
    ['step "one" { animat: { a: 2 } }', /step has no "animat" property — did you mean "animate"\?/],
    ['label at (0, 0) = "hi" { dir: rtl }', /label has no "dir" property/],
    [
      'label at (0, 0) = "hi" { colour: primary }',
      /label has no "colour" property — did you mean "color"\?/,
    ],
  ])('refuses %s', (line, message) => {
    expect(() => compile(scene(`  ${line}`))).toThrow(message);
  });

  it('names the line', () => {
    try {
      compile(scene('  slider a { label: "ok" }\n  toggle on { show: on }'));
      expect.unreachable();
    } catch (e) {
      expect((e as { line?: number }).line).toBe(8);
    }
  });
});

describe('labels on a picker', () => {
  it.each([
    ['too few', 'picker mode { labels: ["frequency"] }'],
    ['too many', 'picker mode { labels: ["a", "b", "c"] }'],
    ['a blank one', 'picker mode { labels: ["frequency", " "] }'],
    ['something that is not a string', 'picker mode { labels: [1, 2] }'],
    ['a single string', 'picker mode { labels: "frequency" }'],
  ])('refuses %s', (_name, line) => {
    expect(() => compile(scene(`  ${line}`))).toThrow(
      /labels: needs one string for each of the 2 options of "mode", in order/
    );
  });
});

describe('every property these statements do read', () => {
  it('still compiles and lands in the ir', () => {
    const ir = compile(
      scene(
        [
          '  slider a { label: "speed", min: 0, max: 4, step: 2 }',
          '  toggle on { label: "show" }',
          '  stepper a { label: "count", step: 1 }',
          '  picker mode { label: "mode", labels: ["frequency", "speed"] }',
          '  button "go" { set: { a: 0 }, animate: { a: 5 }, dur: 400, ease: linear }',
          '  button "flip" { toggle: on }',
          '  button "bump" { step: { a: 1 } }',
          '  point p = (a, 0)',
          '  label at (0, 1) = "a = ${a}" { size: 14, anchor: middle, color: primary, show: on, alpha: 0.5 }',
          '  label at (0, 2) = "x^2" { tex }',
          '  step "one" { set: { a: 1 }, hint: "look", indicate: [p] }',
          '  step "two" { animate: { a: 3 }, dur: 300, ease: linear, wait: a >= 3, focus: p }',
        ].join('\n')
      )
    );
    const controls = ir.controls ?? [];
    const timeline = ir.timeline ?? [];
    expect(controls.map((c) => c.as)).toEqual([
      'slider',
      'toggle',
      'stepper',
      'picker',
      'button',
      'button',
      'button',
    ]);
    expect(controls[0]).toMatchObject({ label: 'speed', min: 0, max: 4, step: 2 });
    expect(controls[3]).toMatchObject({ labels: ['frequency', 'speed'] });
    expect(controls[4]).toMatchObject({ set: { a: 0 }, animate: { a: 5 }, duration: 400 });
    expect(timeline).toHaveLength(2);
    expect(timeline[0]).toMatchObject({ hint: 'look', indicate: ['p'] });
    const labels = ir.objects.filter((o) => o.type === 'label');
    expect(labels[0]).toMatchObject({ fontSize: 14, anchor: 'middle' });
    expect(labels[1]).toMatchObject({ tex: true });
  });
});
