import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import StuckLadder from '@/components/lesson/StuckLadder';

const ladder = { steps: [{ tex: 'a = 1' }, { tex: 'b = 2' }, { tex: 'c = 3' }] };

describe('StuckLadder', () => {
  it('shows only the button until asked', () => {
    const { container } = render(<StuckLadder ladder={ladder} />);
    expect(screen.getByRole('button', { name: "I'm stuck" })).toBeTruthy();
    expect(container.querySelectorAll('li')).toHaveLength(0);
  });

  it('opens one step at a time and reports how far the student got', () => {
    const onStep = vi.fn();
    const { container } = render(<StuckLadder ladder={ladder} onStep={onStep} />);
    fireEvent.click(screen.getByRole('button', { name: "I'm stuck" }));
    expect(container.querySelectorAll('li')).toHaveLength(1);
    fireEvent.click(screen.getByRole('button', { name: 'Next step' }));
    expect(container.querySelectorAll('li')).toHaveLength(2);
    expect(onStep.mock.calls.map((c) => c[0])).toEqual([1, 2]);
    fireEvent.click(screen.getByRole('button', { name: 'Next step' }));
    expect(onStep).toHaveBeenLastCalledWith(3);
    expect(screen.queryByRole('button', { name: 'Next step' })).toBeNull();
  });

  it('offers the tutor once the last step is open, and only if there is one', () => {
    const onAskTutor = vi.fn();
    const { unmount } = render(<StuckLadder ladder={ladder} onAskTutor={onAskTutor as never} />);
    fireEvent.click(screen.getByRole('button', { name: "I'm stuck" }));
    expect(screen.queryByRole('button', { name: /ask the tutor/i })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Show all steps' }));
    fireEvent.click(screen.getByRole('button', { name: /ask the tutor/i }));
    expect(onAskTutor).toHaveBeenCalledOnce();
    unmount();

    render(<StuckLadder ladder={ladder} />);
    fireEvent.click(screen.getByRole('button', { name: "I'm stuck" }));
    fireEvent.click(screen.getByRole('button', { name: 'Show all steps' }));
    expect(screen.queryByRole('button', { name: /ask the tutor/i })).toBeNull();
  });

  it('cannot be opened once the answer is checked, but stays open if it was', () => {
    const { rerender, container } = render(<StuckLadder ladder={ladder} disabled />);
    expect(container.innerHTML).toBe('');
    rerender(<StuckLadder ladder={ladder} />);
    fireEvent.click(screen.getByRole('button', { name: "I'm stuck" }));
    rerender(<StuckLadder ladder={ladder} disabled />);
    expect(container.querySelectorAll('li')).toHaveLength(1);
  });

  it('renders nothing for an exercise without a ladder', () => {
    const { container } = render(<StuckLadder ladder={undefined} />);
    expect(container.innerHTML).toBe('');
  });
});
