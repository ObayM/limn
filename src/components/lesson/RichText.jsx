'use client';
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import katex from 'katex';
import { texColors, themeTex } from '@/engine/colors';
import { ROLE_EVENT } from '@/engine/runtime/roleEvent';
import { arabicMath, bookMath } from '@/engine/artex';
import { useLook } from '@/engine/look';
import { useMathNotation } from '@/engine/artex/context';
import { displayFractions, displayMath, proseBlocks } from '@/engine/prose';
import { COLOR_TOKENS } from '@/engine/roles';
import { useLive } from '@/engine/runtime/LiveText';
import { proseShown } from '@/engine/runtime/beats';
import { useTerm } from './Terms';
import { useLink } from './LinkProvider';
import { cue, cued } from './reveal';

export const proseClass = 'read scroll-quiet block text-neutral-800';

const LATIN = {
  dir: 'ltr',
  numerals: 'decimal',
  html: (src, displayMode) =>
    themeTex(katex.renderToString(texColors(src), { throwOnError: false, displayMode })),
};

const WRAP_FROM = 20;

const ARABIC = {
  dir: undefined,
  numerals: 'arabic-indic',
  html: (src, displayMode, breakable) =>
    arabicMath(src, displayMode, breakable ?? src.length > WRAP_FROM).html,
};

const bookNotation = (names) => ({
  dir: undefined,
  numerals: 'decimal',
  html: (src, displayMode, breakable) =>
    bookMath(src, displayMode, breakable ?? src.length > WRAP_FROM, names),
});

const CELL_ALIGN = { start: 'text-start', center: 'text-center', end: 'text-end' };
const MATH_SPAN = /\$[^$]*\$/g;
const WORDY_CELL = 28;

const announceRole = (el, role) =>
  el.dispatchEvent(new CustomEvent(ROLE_EVENT, { detail: role, bubbles: true }));

const INLINE = String.raw`\$\$([^$]+)\$\$|\$([^$]+)\$|\*\*([^*]+)\*\*|\*([^*]+)\*|\[([^\]\n]+)\]\{(${COLOR_TOKENS.join('|')})(?::([\w-]+))?\}|\[([^\]\n]+)\]\(lesson:([a-z0-9-]+)\)|\[([^\]\n]+)\]\{term:([a-z][a-z0-9_]*)\}|\[([^\]\n]+)\]\{drag:([A-Za-z_]\w*)\}`;

const LINK_INLINE = `${INLINE}|\\[([^\\]\\n]+)\\]\\(([^)\\s]*)\\)`;

const internalHref = (href) =>
  (/^\/courses\/[\w\-./?=&%]*$/.test(href) || /^\/topics\/[a-z0-9-]+(\?[\w\-=&%]*)?$/.test(href)) &&
  !href.includes('..') &&
  !href.includes('//');

const POPOVER_WIDTH = 320;
const EDGE = 8;

function Term({ id, children }) {
  const term = useTerm(id);
  const look = useLook();
  const [at, setAt] = useState(null);
  const trigger = useRef(null);
  const panelId = useId();

  useEffect(() => {
    if (!at) return;
    const close = () => setAt(null);
    const onKey = (e) => e.key === 'Escape' && close();
    const onDown = (e) => {
      const inside =
        trigger.current?.contains(e.target) || document.getElementById(panelId)?.contains(e.target);
      if (!inside) close();
    };
    window.addEventListener('scroll', close, true);
    window.addEventListener('resize', close);
    document.addEventListener('keydown', onKey);
    document.addEventListener('pointerdown', onDown);
    return () => {
      window.removeEventListener('scroll', close, true);
      window.removeEventListener('resize', close);
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('pointerdown', onDown);
    };
  }, [at, panelId]);

  if (!term) return children;

  const toggle = () => {
    if (at) return setAt(null);
    const el = trigger.current;
    const box = el.getBoundingClientRect();
    const vw = document.documentElement.clientWidth;
    const vh = window.innerHeight;
    const width = Math.min(POPOVER_WIDTH, vw - 2 * EDGE);
    const left = Math.max(EDGE, Math.min(box.left + box.width / 2 - width / 2, vw - width - EDGE));
    const below = box.bottom < vh * 0.6;
    setAt({
      dir: getComputedStyle(el).direction,
      style: below
        ? { left, width, top: box.bottom + 6 }
        : { left, width, bottom: vh - box.top + 6 },
    });
  };

  return (
    <>
      <button
        ref={trigger}
        type="button"
        onClick={toggle}
        aria-expanded={Boolean(at)}
        aria-controls={at ? panelId : undefined}
        className="cursor-help underline decoration-neutral-400 decoration-dotted decoration-2 underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-500"
      >
        {children}
      </button>
      {at &&
        createPortal(
          <span
            id={panelId}
            role="note"
            data-look={look?.theme}
            dir={at.dir}
            style={at.style}
            className="limn-root fixed z-50 block rounded-xl border border-neutral-300 bg-card px-4 py-3 text-start"
          >
            <strong className="block text-[0.9375rem] font-semibold leading-7 text-neutral-900">
              {term.label}
            </strong>
            <RichText className="read-sm block text-neutral-800">{term.text}</RichText>
          </span>,
          document.body
        )}
    </>
  );
}

const DRAG_SPAN = 240;

function Drag({ param, name, children }) {
  const from = useRef(null);
  if (!param) return children;

  const { value, min, max, step, set } = param;
  const px = Math.max(3, Math.min(16, DRAG_SPAN / ((max - min) / step)));
  const to = (v) => set(Math.max(min, Math.min(max, min + Math.round((v - min) / step) * step)));
  const KEYS = {
    ArrowRight: value + step,
    ArrowUp: value + step,
    ArrowLeft: value - step,
    ArrowDown: value - step,
    Home: min,
    End: max,
  };

  return (
    <span
      role="slider"
      dir="auto"
      tabIndex={0}
      aria-label={name}
      aria-valuemin={min}
      aria-valuemax={max}
      aria-valuenow={value}
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture?.(e.pointerId);
        from.current = { x: e.clientX, value };
      }}
      onPointerMove={(e) => {
        if (from.current)
          to(from.current.value + Math.round((e.clientX - from.current.x) / px) * step);
      }}
      onPointerUp={() => (from.current = null)}
      onPointerCancel={() => (from.current = null)}
      onKeyDown={(e) => {
        if (!(e.key in KEYS)) return;
        e.preventDefault();
        to(KEYS[e.key]);
      }}
      className="cursor-ew-resize touch-pan-y select-none rounded-sm border-b-2 border-dotted border-primary-500 font-semibold text-primary-600 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-500"
    >
      {children}
    </span>
  );
}

const MIN_FIT = 0.85;

function DisplayMath({ as: Tag, tex, math, className }) {
  const ref = useRef(null);
  const html = math.html(tex, true);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    let width = -1;
    const fit = () => {
      el.style.removeProperty('--fit');
      delete el.dataset.wrap;
      const room = el.clientWidth;
      const natural = el.scrollWidth;
      if (natural <= room + 1) return;
      const scale = room / natural;
      if (scale >= MIN_FIT) {
        el.style.setProperty('--fit', scale.toFixed(3));
      } else {
        el.style.setProperty('--fit', MIN_FIT);
        el.dataset.wrap = '';
      }
    };
    if (typeof ResizeObserver === 'undefined') return;
    const watch = new ResizeObserver(() => {
      if (el.clientWidth === width) return;
      width = el.clientWidth;
      fit();
    });
    watch.observe(el);
    document.fonts?.ready.then(fit);
    document.fonts?.addEventListener('loadingdone', fit);
    el.addEventListener('refit', fit);
    return () => {
      watch.disconnect();
      document.fonts?.removeEventListener('loadingdone', fit);
      el.removeEventListener('refit', fit);
    };
  }, [html]);

  return (
    <Tag
      ref={ref}
      dir={math.dir}
      className={className}
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}

function renderInline(text, math) {
  const re = new RegExp(math.links ? LINK_INLINE : INLINE, 'g');
  const parts = [];
  let last = 0;
  let key = 0;
  let m;

  while ((m = re.exec(text)) !== null) {
    if (m.index > last) parts.push(text.slice(last, m.index));
    if (m[1] != null) {
      parts.push(
        <DisplayMath key={key++} as="span" tex={m[1]} math={math} className="math-display" />
      );
    } else if (m[2] != null) {
      parts.push(
        <span
          key={key++}
          dir={math.dir}
          dangerouslySetInnerHTML={{ __html: math.html(m[2], false) }}
        />
      );
    } else if (m[3] != null) {
      parts.push(
        <strong key={key++} className="font-bold text-neutral-900">
          {renderInline(m[3], math)}
        </strong>
      );
    } else if (m[4] != null) {
      parts.push(
        <em key={key++} className="italic text-neutral-800">
          {renderInline(m[4], math)}
        </em>
      );
    } else if (m[5] != null) {
      const role = m[7];
      parts.push(
        <span
          key={key++}
          data-role={role}
          className="font-semibold"
          style={{ color: `var(--text-color-${m[6]}-600, var(--color-${m[6]}-600))` }}
          onPointerEnter={role ? (e) => announceRole(e.currentTarget, role) : undefined}
          onPointerLeave={role ? (e) => announceRole(e.currentTarget, null) : undefined}
        >
          {renderInline(m[5], math)}
        </span>
      );
    } else if (m[8] != null) {
      parts.push(
        <a
          key={key++}
          href={`/l/${m[9]}`}
          className="font-semibold text-primary-600 underline decoration-2 underline-offset-4"
        >
          {renderInline(m[8], math)}
        </a>
      );
    } else if (m[10] != null) {
      parts.push(
        <Term key={key++} id={m[11]}>
          {renderInline(m[10], math)}
        </Term>
      );
    } else if (m[12] != null) {
      parts.push(
        <Drag key={key++} name={m[13]} param={math.live?.param(m[13]) ?? null}>
          {renderInline(m[12], math)}
        </Drag>
      );
    } else if (m[14] != null) {
      parts.push(
        internalHref(m[15]) ? (
          <math.Link
            key={key++}
            href={m[15]}
            className="font-semibold text-primary-600 underline decoration-2 underline-offset-4"
          >
            {renderInline(m[14], math)}
          </math.Link>
        ) : (
          <span key={key++}>{renderInline(m[14], math)}</span>
        )
      );
    }
    last = re.lastIndex;
  }
  if (last < text.length) parts.push(text.slice(last));
  return parts;
}

function renderBlock(block, i, math, shown) {
  const gap = i === 0 ? '' : block.tight ? 'mt-2' : 'mt-4';

  if (block.kind === 'math') {
    return (
      <DisplayMath
        key={i}
        as="div"
        tex={block.tex}
        math={math}
        className={cued(
          i > 0 ? 'math-display mt-5 text-center' : 'math-display text-center',
          shown
        )}
      />
    );
  }

  if (block.kind === 'list') {
    const Tag = block.ordered ? 'ol' : 'ul';
    return (
      <Tag
        key={i}
        start={block.ordered && block.start !== 1 ? block.start : undefined}
        style={block.ordered ? { listStyleType: math.numerals } : undefined}
        className={`${gap} ${block.ordered ? 'ps-7' : 'list-disc ps-6'} marker:text-neutral-500`}
      >
        {block.items.map((item, k) => (
          <li key={k} className={cued(k > 0 ? 'mt-1' : '', shown, k)}>
            {renderInline(item, math)}
          </li>
        ))}
      </Tag>
    );
  }

  if (block.kind === 'table') {
    const wordy = block.align.map((_, c) =>
      [block.head?.[c], ...block.rows.map((row) => row[c])].some(
        (text) => text && text.replace(MATH_SPAN, 'x').length > WORDY_CELL
      )
    );
    const cell = (c, r, off = false) =>
      `${off ? 'border-transparent' : 'border-neutral-200'} px-3 py-2 sm:px-4 ${c > 0 ? 'border-s' : ''} ${r > 0 ? 'border-t' : ''} ${CELL_ALIGN[block.align[c]] ?? 'text-start'} ${wordy[c] ? 'min-w-[11rem]' : ''}`;
    return (
      <div
        key={i}
        className={cued(
          `${gap} scroll-quiet w-fit rounded-xl border border-neutral-200 bg-card`,
          shown
        )}
      >
        <table className="border-collapse leading-snug">
          {block.head && (
            <thead>
              <tr>
                {block.head.map((h, c) => (
                  <th
                    key={c}
                    scope="col"
                    className={`bg-neutral-50 font-bold text-neutral-900 ${cell(c, 0)}`}
                  >
                    {renderInline(h, math)}
                  </th>
                ))}
              </tr>
            </thead>
          )}
          <tbody>
            {block.rows.map((row, r) => (
              <tr key={r} className={r > 0 ? cue(shown, r) : undefined}>
                {row.map((text, c) => (
                  <td
                    key={c}
                    className={cell(c, block.head ? r + 1 : r, shown !== undefined && r >= shown)}
                  >
                    {renderInline(text, math)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  }

  return (
    <p key={i} className={cued(gap, shown)}>
      {renderInline(block.text, math)}
    </p>
  );
}

const isLive = (text) => text.includes('${') || text.includes(']{drag:');

export default function RichText({ children, ...rest }) {
  const text = typeof children === 'string' ? children : '';
  return isLive(text) ? <LiveRichText text={text} {...rest} /> : <Rich text={text} {...rest} />;
}

function LiveRichText({ text, ...rest }) {
  const live = useLive();
  return <Rich text={live ? live.fill(text) : text} live={live} {...rest} />;
}

function Rich({
  text,
  live = null,
  className = '',
  blocks = false,
  reveal = undefined,
  fullFractions = false,
  links = false,
}) {
  const look = useLook();
  const arabic = look ? bookNotation(look.names) : ARABIC;
  const notation = useMathNotation() === 'ar' ? arabic : LATIN;
  const sized = fullFractions
    ? { ...notation, html: (src, display) => notation.html(displayFractions(src), display, true) }
    : notation;
  const withLive = live ? { ...sized, live } : sized;
  const Link = useLink();
  const math = links ? { ...withLive, links, Link } : withLive;
  const base = fullFractions ? 'rich-text full-fractions' : 'rich-text';
  const cls = className ? `${base} ${className}` : base;

  let parsed;
  if (blocks) {
    parsed = proseBlocks(text);
    const plain =
      parsed.length === 0 ||
      (parsed.length === 1 && (parsed[0].kind === 'p' || parsed[0].kind === 'math'));
    if (plain) return <span className={cued(cls, reveal)}>{renderInline(text, math)}</span>;
  } else {
    const paragraphs = text.split(/\n\n+/);
    if (paragraphs.length <= 1) return <span className={cls}>{renderInline(text, math)}</span>;
    parsed = paragraphs.map((para) => {
      const tex = displayMath(para);
      return tex === null ? { kind: 'p', text: para } : { kind: 'math', tex };
    });
  }

  const shown = reveal === undefined ? undefined : proseShown(parsed, reveal);

  return (
    <div className={cls}>{parsed.map((block, i) => renderBlock(block, i, math, shown?.[i]))}</div>
  );
}
