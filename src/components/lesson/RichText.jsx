'use client';
import katex from 'katex';
import { texColors, themeTex } from '@/engine/colors';
import { ROLE_EVENT } from '@/engine/runtime/roleEvent';
import { arabicMath } from '@/engine/artex';
import { useMathNotation } from '@/engine/artex/context';
import { displayMath, proseBlocks } from '@/engine/prose';
import { COLOR_TOKENS } from '@/engine/roles';

export const proseClass = 'read block text-neutral-800';

const LATIN = {
  dir: 'ltr',
  numerals: 'decimal',
  html: (src, displayMode) =>
    themeTex(katex.renderToString(texColors(src), { throwOnError: false, displayMode })),
};

const ARABIC = {
  dir: undefined,
  numerals: 'arabic-indic',
  html: (src, displayMode) => arabicMath(src, displayMode).html,
};

const CELL_ALIGN = { start: 'text-start', center: 'text-center', end: 'text-end' };
const MATH_SPAN = /\$[^$]*\$/g;
const WORDY_CELL = 28;

const announceRole = (el, role) =>
  el.dispatchEvent(new CustomEvent(ROLE_EVENT, { detail: role, bubbles: true }));

const INLINE = String.raw`\$\$([^$]+)\$\$|\$([^$]+)\$|\*\*([^*]+)\*\*|\*([^*]+)\*|\[([^\]\n]+)\]\{(${COLOR_TOKENS.join('|')})(?::([\w-]+))?\}|\[([^\]\n]+)\]\(lesson:([a-z0-9-]+)\)`;

function renderInline(text, math) {
  const re = new RegExp(INLINE, 'g');
  const parts = [];
  let last = 0;
  let key = 0;
  let m;

  while ((m = re.exec(text)) !== null) {
    if (m.index > last) parts.push(text.slice(last, m.index));
    if (m[1] != null) {
      parts.push(
        <span
          key={key++}
          dir={math.dir}
          className="math-display"
          dangerouslySetInnerHTML={{ __html: math.html(m[1], true) }}
        />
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
    }
    last = re.lastIndex;
  }
  if (last < text.length) parts.push(text.slice(last));
  return parts;
}

function renderBlock(block, i, math) {
  const gap = i === 0 ? '' : block.tight ? 'mt-2' : 'mt-4';

  if (block.kind === 'math') {
    return (
      <div
        key={i}
        dir={math.dir}
        className={i > 0 ? 'math-display mt-5 text-center' : 'math-display text-center'}
        dangerouslySetInnerHTML={{ __html: math.html(block.tex, true) }}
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
          <li key={k} className={k > 0 ? 'mt-1' : ''}>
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
    const cell = (c, r) =>
      `border-neutral-200 px-3 py-2 sm:px-4 ${c > 0 ? 'border-s' : ''} ${r > 0 ? 'border-t' : ''} ${CELL_ALIGN[block.align[c]] ?? 'text-start'} ${wordy[c] ? 'min-w-[11rem]' : ''}`;
    return (
      <div
        key={i}
        className={`${gap} w-fit max-w-full overflow-x-auto rounded-xl border border-neutral-200 bg-card`}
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
              <tr key={r}>
                {row.map((text, c) => (
                  <td key={c} className={cell(c, block.head ? r + 1 : r)}>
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
    <p key={i} className={gap}>
      {renderInline(block.text, math)}
    </p>
  );
}

export default function RichText({ children, className = '', blocks = false }) {
  const math = useMathNotation() === 'ar' ? ARABIC : LATIN;
  const text = typeof children === 'string' ? children : '';
  const cls = className ? `rich-text ${className}` : 'rich-text';

  let parsed;
  if (blocks) {
    parsed = proseBlocks(text);
    const plain =
      parsed.length === 0 ||
      (parsed.length === 1 && (parsed[0].kind === 'p' || parsed[0].kind === 'math'));
    if (plain) return <span className={cls}>{renderInline(text, math)}</span>;
  } else {
    const paragraphs = text.split(/\n\n+/);
    if (paragraphs.length <= 1) return <span className={cls}>{renderInline(text, math)}</span>;
    parsed = paragraphs.map((para) => {
      const tex = displayMath(para);
      return tex === null ? { kind: 'p', text: para } : { kind: 'math', tex };
    });
  }

  return <div className={cls}>{parsed.map((block, i) => renderBlock(block, i, math))}</div>;
}
