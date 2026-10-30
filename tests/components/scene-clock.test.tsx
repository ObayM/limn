import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import { compile } from '@/engine/lang';
import { Scene } from '@/engine/runtime/Scene';

function useMotionPreference(reduce: boolean) {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: query.includes('prefers-reduced-motion') && reduce,
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  }));
}

function useFrames() {
  vi.useFakeTimers({ toFake: ['requestAnimationFrame', 'cancelAnimationFrame', 'performance'] });
}

const ring = (extra = '') =>
  compile(`scene plane {
  x: [-2, 2]
  y: [-2, 2]
  param speed = 0.5 { range: [0, 2], step: 0.5 }
  param ph = 0 { clock: speed, wrap: 1 }
  point q = (cos(2*PI*ph), sin(2*PI*ph))
  label at (0, 1.5) = "ph \${fixed(ph, 2)}"
  slider speed { label: "speed" }
${extra}
}`);

const phase = () => Number(screen.getByText(/^ph /).textContent?.slice(3));

const wait = (ms: number) =>
  act(() => {
    vi.advanceTimersByTime(ms);
  });

afterEach(() => {
  vi.useRealTimers();
});

describe('a clock param', () => {
  it('advances on its own, at the rate its expression reads', () => {
    useMotionPreference(false);
    useFrames();
    const { unmount } = render(<Scene ir={ring()} />);
    expect(phase()).toBe(0);
    wait(1000);
    expect(phase()).toBeCloseTo(0.5, 1);

    fireEvent.change(screen.getByLabelText('speed'), { target: { value: '0' } });
    const stopped = phase();
    wait(1000);
    expect(phase()).toBe(stopped);
    unmount();
  });

  it('wraps back into [0, wrap)', () => {
    useMotionPreference(false);
    useFrames();
    const { unmount } = render(<Scene ir={ring()} />);
    wait(2400);
    expect(phase()).toBeCloseTo(0.2, 1);
    unmount();
  });

  it('stays at its start under prefers-reduced-motion', () => {
    useMotionPreference(true);
    useFrames();
    const { unmount } = render(<Scene ir={ring()} />);
    wait(1000);
    expect(phase()).toBe(0);
    unmount();
  });

  it('pauses while the scene is off screen', () => {
    useMotionPreference(false);
    useFrames();
    const seen: ((entries: { isIntersecting: boolean }[]) => void)[] = [];
    vi.stubGlobal(
      'IntersectionObserver',
      class {
        constructor(cb: (entries: { isIntersecting: boolean }[]) => void) {
          seen.push(cb);
        }
        observe() {}
        disconnect() {}
      }
    );
    const { unmount } = render(<Scene ir={ring()} />);
    expect(seen.length).toBe(1);
    wait(1000);
    expect(phase()).toBe(0);

    act(() => seen[0]([{ isIntersecting: true }]));
    wait(1000);
    const shown = phase();
    expect(shown).toBeCloseTo(0.5, 1);

    act(() => seen[0]([{ isIntersecting: false }]));
    wait(1000);
    expect(phase()).toBe(shown);
    unmount();
  });

  it('is not reported as the student touching the scene', () => {
    useMotionPreference(false);
    useFrames();
    const onScopeChange = vi.fn();
    const { unmount } = render(<Scene ir={ring()} onScopeChange={onScopeChange} />);
    const calls = onScopeChange.mock.calls.length;
    wait(1000);
    expect(phase()).toBeGreaterThan(0);
    expect(onScopeChange.mock.calls.length).toBe(calls);

    fireEvent.change(screen.getByLabelText('speed'), { target: { value: '1' } });
    expect(onScopeChange.mock.calls.length).toBe(calls + 1);
    expect(onScopeChange.mock.lastCall?.[0]).toMatchObject({ speed: 1 });
    unmount();
  });

  it('keeps running through a timeline step instead of snapping back', () => {
    useMotionPreference(false);
    useFrames();
    const { unmount } = render(
      <Scene ir={ring('  step "start"\n  step "faster" { set: { speed: 1 } }')} />
    );
    wait(1000);
    const before = phase();
    expect(before).toBeGreaterThan(0.3);
    fireEvent.click(screen.getByText('Play'));
    wait(100);
    expect(phase()).toBeGreaterThan(before);
    unmount();
  });
});
