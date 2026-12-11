import React, { useState } from 'react';
import { describe, it, expect } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { compileLesson } from '@/engine/lang';
import { lessonSchema } from '@/engine/ir/lesson';
import { LocaleProvider } from '@/components/i18n/LocaleProvider';
import SlideView from '@/components/lesson/SlideView';

const SLIDE = lessonSchema.parse(
  compileLesson(`lesson "L" {
  slide "s" {
    id: "s"
    scene flow {
      box ra = "Right atrium"
      box fo = "Foramen ovale"
      box la = "Left atrium"
      ra -> fo -> la
    }
    hotspot {
      ask "Follow the blood."
      path: [ra, fo, la]
      miss "Where is the shortcut?"
    }
  }
}`)
).slides[0];

const path = (SLIDE.exercise as any).path;
const centre = (i: number) => [path[i].x + path[i].w / 2, path[i].y + path[i].h / 2];

function Harness({ start }: { start: unknown }) {
  const [value, setValue] = useState<unknown>(start);
  return (
    <LocaleProvider lang="en">
      <SlideView
        slide={SLIDE}
        value={value}
        checked={false}
        correct={null}
        onChange={setValue}
        goalsMet={[]}
        onScopeChange={() => {}}
      />
    </LocaleProvider>
  );
}

const steps = (c: HTMLElement) => c.querySelectorAll('[data-path-step]').length;

describe('a hotspot path on the page', () => {
  it('numbers the parts reached and says where to go next', () => {
    const { container } = render(<Harness start={[centre(0)]} />);
    expect(steps(container)).toBe(1);
    expect(screen.getByText('Right. Tap where it goes next.')).toBeTruthy();
  });

  it('shows the miss after a wrong tap and keeps the taps so far', () => {
    const { container } = render(<Harness start={[centre(0), centre(2)]} />);
    expect(steps(container)).toBe(1);
    expect(screen.getByText('Where is the shortcut?')).toBeTruthy();
    expect(screen.queryByText('Right. Tap where it goes next.')).toBeNull();
  });

  it('adds each tap to the list, and stops taking taps once traced', () => {
    const { container } = render(<Harness start={[]} />);
    const scene = screen.getByRole('application');
    fireEvent.keyDown(scene, { key: 'Enter' });
    expect(screen.getByText('Where is the shortcut?')).toBeTruthy();
    const done = render(<Harness start={[0, 1, 2].map(centre)} />);
    expect(steps(done.container)).toBe(3);
    expect(done.container.querySelector('[role="application"]')).toBeNull();
    expect(screen.getByText('Every tap right first time.')).toBeTruthy();
    expect(steps(container)).toBe(0);
  });
});
