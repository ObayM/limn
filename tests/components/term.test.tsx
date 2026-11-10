import React from 'react';
import { describe, it, expect } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import RichText from '@/components/lesson/RichText';
import { TermsProvider } from '@/components/lesson/Terms';
import SlideView from '@/components/lesson/SlideView';

const TERMS = [
  { key: 'drift', label: 'Drift velocity', text: 'The slow **average** speed, $v_d$.' },
];
const TEXT = 'The [drift velocity]{term:drift} is tiny.';

const view = (terms: typeof TERMS = TERMS) =>
  render(
    <TermsProvider terms={terms}>
      <RichText blocks>{TEXT}</RichText>
      <p>elsewhere</p>
    </TermsProvider>
  );

describe('a glossary word in the text', () => {
  it('is a button on the word, closed to begin with', () => {
    view();
    const word = screen.getByRole('button', { name: 'drift velocity' });
    expect(word.getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByRole('note')).toBeNull();
    expect(document.body.textContent).toContain('The drift velocity is tiny.');
  });

  it('opens its meaning on a tap, with the word and rendered text', () => {
    view();
    const word = screen.getByRole('button', { name: 'drift velocity' });
    fireEvent.click(word);

    const note = screen.getByRole('note');
    expect(word.getAttribute('aria-expanded')).toBe('true');
    expect(word.getAttribute('aria-controls')).toBe(note.id);
    expect(note.querySelector('strong')!.textContent).toBe('Drift velocity');
    expect(note.textContent).toContain('The slow average speed');
    expect(note.querySelector('.katex')).toBeTruthy();
  });

  it('closes on a second tap, on Escape and on a tap elsewhere', () => {
    view();
    const word = screen.getByRole('button', { name: 'drift velocity' });

    fireEvent.click(word);
    fireEvent.click(word);
    expect(screen.queryByRole('note')).toBeNull();

    fireEvent.click(word);
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('note')).toBeNull();

    fireEvent.click(word);
    fireEvent.pointerDown(screen.getByText('elsewhere'));
    expect(screen.queryByRole('note')).toBeNull();
  });

  it('stays open while you tap inside it', () => {
    view();
    fireEvent.click(screen.getByRole('button', { name: 'drift velocity' }));
    fireEvent.pointerDown(screen.getByRole('note'));
    expect(screen.getByRole('note')).toBeTruthy();
  });

  it('reads as plain text where no glossary is at hand', () => {
    view([]);
    expect(screen.queryByRole('button')).toBeNull();
    expect(document.body.textContent).toContain('The drift velocity is tiny.');
  });

  it('reads as plain text for a key the glossary does not hold', () => {
    render(
      <TermsProvider terms={TERMS}>
        <RichText>{'An [ampere]{term:amp} here.'}</RichText>
      </TermsProvider>
    );
    expect(screen.queryByRole('button')).toBeNull();
    expect(document.body.textContent).toContain('An ampere here.');
  });
});

describe('a slide that carries its own glossary', () => {
  const slide = { id: 's', body: [{ kind: 'prose' as const, text: TEXT }], terms: TERMS };
  const show = (s: object) =>
    render(
      <SlideView
        slide={s}
        value={null}
        checked={false}
        correct={undefined}
        onChange={() => {}}
        goalsMet={[]}
        onScopeChange={undefined}
      />
    );

  it('opens the word with no lesson around it', () => {
    show(slide);
    fireEvent.click(screen.getByRole('button', { name: 'drift velocity' }));
    expect(screen.getByRole('note').textContent).toContain('Drift velocity');
  });

  it('opens the word from the question of an exercise', () => {
    show({
      id: 's',
      body: [],
      terms: TERMS,
      exercise: {
        kind: 'quiz',
        prompt: 'What is the [drift velocity]{term:drift}?',
        hints: [],
        options: [
          { text: 'slow', correct: true },
          { text: 'fast', correct: false },
        ],
      },
    });
    fireEvent.click(screen.getByRole('button', { name: 'drift velocity' }));
    expect(screen.getByRole('note').textContent).toContain('Drift velocity');
  });

  it('leaves the word plain without it', () => {
    show({ ...slide, terms: undefined });
    expect(screen.queryByRole('button', { name: 'drift velocity' })).toBeNull();
  });
});
