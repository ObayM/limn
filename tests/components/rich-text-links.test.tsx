import { describe, it, expect } from 'vitest';
import { render } from '@testing-library/react';
import RichText from '@/components/lesson/RichText';

const tutor = (src: string) => render(<RichText links>{src}</RichText>).container;
const lesson = (src: string) => render(<RichText>{src}</RichText>).container;

describe('links in tutor replies', () => {
  it('turns an internal course link into an anchor with that href', () => {
    const box = tutor('Revise [Indices](/courses/pure/pure-indices) first.');
    const a = box.querySelector('a')!;
    expect(a.getAttribute('href')).toBe('/courses/pure/pure-indices');
    expect(a.textContent).toBe('Indices');
    expect(box.textContent).toBe('Revise Indices first.');
  });

  it('keeps a slide query on an internal link', () => {
    const a = tutor('[Rules](/courses/pure/rules?slide=laws)').querySelector('a')!;
    expect(a.getAttribute('href')).toBe('/courses/pure/rules?slide=laws');
  });

  it('links a topic, with or without a slide query', () => {
    const a = tutor('[Fractions](/topics/ar-topic-fractions?slide=add)').querySelector('a')!;
    expect(a.getAttribute('href')).toBe('/topics/ar-topic-fractions?slide=add');
    expect(tutor('[Fractions](/topics/topic-fractions)').querySelector('a')).not.toBeNull();
  });

  it('renders math inside the link text', () => {
    const a = tutor('[the $x^2$ rule](/courses/pure/rules)').querySelector('a')!;
    expect(a.querySelector('.katex')).not.toBeNull();
  });

  it.each([
    ['https://evil.example', '[click](https://evil.example)'],
    ['//evil.example', '[click](//evil.example)'],
    ['javascript:', '[click](javascript:alert)'],
    ['/admin', '[click](/admin)'],
    ['a dot dot escape', '[click](/courses/../admin)'],
    ['a topic dot dot escape', '[click](/topics/../admin)'],
    ['a topic with a nested path', '[click](/topics/x/y)'],
    ['a double slash inside', '[click](/courses//evil.example)'],
    ['a relative path', '[click](courses/pure/rules)'],
    ['an empty href', '[click]()'],
    ['a data url', '[click](data:text/html,hi)'],
  ])('leaves %s as plain text', (_name, src) => {
    const box = tutor(src);
    expect(box.querySelector('a')).toBeNull();
    expect(box.textContent).toBe('click');
  });

  it('does not link in lesson prose, which never opts in', () => {
    const box = lesson('[Indices](/courses/pure/pure-indices)');
    expect(box.querySelector('a')).toBeNull();
    expect(box.textContent).toBe('[Indices](/courses/pure/pure-indices)');
  });

  it('leaves the existing lesson: links alone in both modes', () => {
    expect(tutor('[next](lesson:abc)').querySelector('a')!.getAttribute('href')).toBe('/l/abc');
    expect(lesson('[next](lesson:abc)').querySelector('a')!.getAttribute('href')).toBe('/l/abc');
  });
});
