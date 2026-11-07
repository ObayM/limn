import { afterEach, describe, it, expect, vi } from 'vitest';
import { render } from '@testing-library/react';
import RichText from '@/components/lesson/RichText';
import { MathNotationProvider } from '@/engine/artex/context';

const html = (src: string) => render(<RichText className="">{src}</RichText>).container.innerHTML;

describe('RichText', () => {
  it('renders inline math', () => {
    const out = html('the angle is $150°$ here');
    expect(out).toContain('katex');
    expect(out).not.toContain('$150°$');
  });

  it('renders math nested inside bold', () => {
    const out = html('**a triangle cannot contain $150°$.**');
    expect(out).toContain('<strong');
    expect(out).toContain('katex');
    expect(out).not.toContain('$150°$');
  });

  it('renders math nested inside italics', () => {
    const out = html('*a rope pulls with $20$ N of force*');
    expect(out).toContain('<em');
    expect(out).toContain('katex');
    expect(out).not.toContain('$20$');
  });

  it('keeps bold and italic markers out of the output', () => {
    expect(html('**loud** and *quiet*')).not.toContain('*');
  });

  it('still renders a display-math paragraph on its own', () => {
    const out = html('lead in\n\n$$x^2 + y^2 = 1$$');
    expect(out).toContain('katex');
    expect(out).not.toContain('$$');
  });
});

describe('math inside right-to-left prose', () => {
  // katex sets no direction of its own. without an ltr island the bidi
  // algorithm reorders its spans and the formula renders backwards.
  it('isolates every math span from the surrounding direction', () => {
    const { container } = render(
      <div dir="rtl">
        <RichText>{'نكتبها $\\lim_{x \\to a} f(x) = L$ ومعناها'}</RichText>
      </div>
    );
    const math = container.querySelector('span[dir="ltr"]');
    expect(math).not.toBeNull();
    expect(math?.querySelector('.katex')).not.toBeNull();
  });

  it('isolates display math too', () => {
    const { container } = render(
      <div dir="rtl">
        <RichText>{'مقدمة\n\n$$x^2 + 1$$\n\nخاتمة'}</RichText>
      </div>
    );
    expect(container.querySelector('div[dir="ltr"] .katex')).not.toBeNull();
  });

  it('leaves the arabic prose itself alone', () => {
    const { container } = render(
      <div dir="rtl">
        <RichText>{'المشتقة تقيس معدل التغير'}</RichText>
      </div>
    );
    expect(container.textContent).toContain('المشتقة تقيس معدل التغير');
    expect(container.querySelector('span[dir="ltr"]')).toBeNull();
  });
});

describe('math in arabic notation', () => {
  const ar = (src: string) =>
    render(
      <MathNotationProvider notation="ar">
        <div dir="rtl">
          <RichText>{src}</RichText>
        </div>
      </MathNotationProvider>
    ).container;

  it('renders rtl mathml in book notation instead of katex', () => {
    const c = ar('الدالة $y = f(x)$ معرفة');
    const math = c.querySelector('math.artex');
    expect(math?.getAttribute('dir')).toBe('rtl');
    expect(math?.textContent).toBe('ص=د(س)');
    expect(c.querySelector('.katex')).toBeNull();
    expect(c.querySelector('span[dir="ltr"]')).toBeNull();
  });

  it('renders a display paragraph as a block', () => {
    const c = ar('قبلها\n\n$$x^2$$');
    expect(c.querySelector('math[display="block"]')?.textContent).toBe('س٢');
  });

  it('leaves latin courses on katex', () => {
    expect(html('$y = f(x)$')).toContain('katex');
    expect(html('$y = f(x)$')).not.toContain('<math dir="rtl"');
  });
});

describe('a display formula wider than its box', () => {
  const sized = (room: number, natural: number) => {
    class Watch {
      constructor(private run: () => void) {}
      observe() {
        this.run();
      }
      disconnect() {}
    }
    vi.stubGlobal('ResizeObserver', Watch);
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(room);
    vi.spyOn(HTMLElement.prototype, 'scrollWidth', 'get').mockReturnValue(natural);
    return render(<RichText blocks>{'before\n\n$$a + b = c$$'}</RichText>).container.querySelector(
      '.math-display'
    ) as HTMLElement;
  };

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('is left alone when it fits', () => {
    const box = sized(300, 300);
    expect(box.style.getPropertyValue('--fit')).toBe('');
    expect(box.dataset.wrap).toBeUndefined();
  });

  it('shrinks to fit, down to 85%', () => {
    const box = sized(300, 330);
    expect(Number(box.style.getPropertyValue('--fit'))).toBeCloseTo(300 / 330, 2);
    expect(box.dataset.wrap).toBeUndefined();
  });

  it('wraps at 85% when shrinking is not enough', () => {
    const box = sized(300, 600);
    expect(box.style.getPropertyValue('--fit')).toBe('0.85');
    expect(box.dataset.wrap).toBe('');
  });
});
