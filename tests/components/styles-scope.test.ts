import { beforeAll, describe, expect, inject, it } from 'vitest';
import postcss, { type Root } from 'postcss';
import { ROOT, scopeSelector } from '../../tools/scope.mjs';

const TAGS = [
  'div',
  'span',
  'p',
  'a',
  'b',
  'strong',
  'i',
  'em',
  'small',
  'sub',
  'sup',
  'mark',
  'abbr',
  'code',
  'kbd',
  'samp',
  'pre',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'ul',
  'ol',
  'li',
  'menu',
  'dl',
  'dt',
  'dd',
  'blockquote',
  'figure',
  'figcaption',
  'details',
  'summary',
  'dialog',
  'hr',
  'table',
  'caption',
  'thead',
  'tbody',
  'tr',
  'th',
  'td',
  'img',
  'video',
  'canvas',
  'audio',
  'iframe',
  'embed',
  'object',
  'progress',
  'meter',
  'button',
  'input',
  'select',
  'optgroup',
  'option',
  'textarea',
  'label',
  'fieldset',
  'legend',
  'math',
  'mi',
  'mo',
  'mn',
  'mrow',
  'svg',
  'g',
  'path',
  'circle',
  'rect',
  'line',
  'text',
  'foreignObject',
];

const CLASS = /^\.((?:\\[0-9a-f]{1,6} ?|\\.|[\w-])+)/i;

const unescape = (s: string) =>
  s.replace(/\\([0-9a-f]{1,6} ?|.)/gi, (_, c: string) =>
    /^[0-9a-f]{1,6} ?$/i.test(c) ? String.fromCodePoint(parseInt(c, 16)) : c
  );

function argEnd(sel: string, open: number) {
  let depth = 0;
  for (let i = open; i < sel.length; i++) {
    const c = sel[i];
    if (c === '\\') i++;
    else if (c === '(') depth++;
    else if (c === ')' && --depth === 0) return i;
  }
  return sel.length;
}

// Widens a selector into one jsdom runs correctly. States, structure, pseudo-elements and any :is or
// :where with a pseudo-class inside become :is(*) (jsdom quietly matches nothing on nested ones), and an
// attribute test only asks that the attribute exists. The result matches a superset of what the real
// selector matches. Class names become short tokens so matching stays fast.
function widen(sel: string, token: (name: string) => string): string {
  let out = '';
  for (let i = 0; i < sel.length; ) {
    const c = sel[i];
    if (c === '\\') {
      out += sel.slice(i, i + 2);
      i += 2;
    } else if (c === '.') {
      const m = CLASS.exec(sel.slice(i))!;
      out += `.${token(unescape(m[1]))}`;
      i += m[0].length;
    } else if (c === '[') {
      const end = sel.indexOf(']', i);
      out += `[${/^\[\s*([\w-]+)/.exec(sel.slice(i, end + 1))![1]}]`;
      i = end + 1;
    } else if (c === ':') {
      const element = sel[i + 1] === ':';
      const start = i + (element ? 2 : 1);
      const name = /^[\w-]*/.exec(sel.slice(start))![0].toLowerCase();
      let end = start + name.length;
      const args = sel[end] === '(' ? [end, argEnd(sel, end)] : null;
      if (args) end = args[1] + 1;
      const inner = args ? sel.slice(args[0] + 1, args[1]) : '';
      if (!element && (name === 'is' || name === 'where') && !inner.includes(':')) {
        out += `:${name}(${widen(inner, token)})`;
      } else if (!element && (name === 'root' || name === 'host')) {
        out += ':root';
      } else {
        out += ':is(*)';
      }
      i = end;
    } else {
      out += c;
      i++;
    }
  }
  return out;
}

function selectorsOf(sheet: Root) {
  const selectors: string[] = [];
  sheet.walkRules((rule) => {
    if (/keyframes$/.test((rule.parent as { name?: string } | undefined)?.name ?? '')) return;
    selectors.push(...rule.selectors);
  });
  return selectors;
}

function hostPage(selectors: string[]) {
  const tokens = new Map<string, string>([[ROOT, ROOT]]);
  const token = (name: string) => {
    if (!tokens.has(name)) tokens.set(name, `k${tokens.size}`);
    return tokens.get(name)!;
  };
  const attrs = new Set<string>(['dir']);
  for (const sel of selectors) {
    widen(sel, token);
    for (const m of sel.matchAll(/(?<!\\)\[\s*([\w-]+)/g)) attrs.add(m[1]);
  }
  const plain = selectors.join(' ').replace(/\\./g, '');
  const tags = TAGS.filter(
    (t) => t === 'div' || t === 'span' || new RegExp(`(?<![\\w.#-])${t}(?![\\w-])`, 'i').test(plain)
  );
  const classes = [...tokens.values()].filter((t) => t !== ROOT).join(' ');

  const page = () => {
    const document = window.document.implementation.createHTMLDocument('');
    const dress = (el: Element) => {
      el.setAttribute('class', classes);
      for (const a of attrs) el.setAttribute(a, a === 'dir' ? 'rtl' : 'x');
      return el;
    };
    const add = (parent: Element, tag = 'div') =>
      parent.appendChild(dress(document.createElement(tag)));
    const tree = (wrap: Element) => {
      for (const tag of tags) add(add(wrap, tag), 'span');
      return wrap;
    };
    dress(document.documentElement);
    dress(document.body);
    const query = (sel: string) => [...document.querySelectorAll(widen(sel, token))];
    return { document, add, tree, query };
  };

  const host = page();
  host.tree(host.add(host.document.body));
  const island = host.add(host.document.body);
  island.classList.add(ROOT);
  host.add(island);
  host.add(host.document.body);

  const own = page();
  const root = own.add(own.document.body);
  root.classList.add(ROOT);
  const limn = own.tree(own.add(root));

  return { host, island, own, root, limn };
}

let raw: string[];
let sheet: Root;
let page: ReturnType<typeof hostPage>;

beforeAll(() => {
  const built = inject('styles');
  raw = selectorsOf(postcss.parse(built.raw));
  sheet = postcss.parse(built.css);
  page = hostPage([...raw, ...selectorsOf(sheet)]);
});

describe('styles.css on a host page', { timeout: 30_000 }, () => {
  it('styles nothing outside a Limn root', () => {
    const leaks: string[] = [];
    for (const sel of selectorsOf(sheet)) {
      const outside = page.host.query(sel).filter((el) => !page.island.contains(el));
      if (outside.length)
        leaks.push(`${sel}  →  ${outside.length} host elements, e.g. <${outside[0].localName}>`);
    }
    expect(leaks).toEqual([]);
  });

  it('matches inside a Limn root what it matched on a page of its own', () => {
    const changed: string[] = [];
    for (const sel of raw) {
      const scoped = scopeSelector(sel);
      const before = page.own.query(sel);
      if (scoped === null) {
        if (before.some((el) => el !== page.own.document.body)) changed.push(`${sel}  dropped`);
        continue;
      }
      const after = page.own.query(scoped);
      const was = before.filter((el) => page.limn.contains(el));
      const now = after.filter((el) => page.limn.contains(el));
      if (was.length !== now.length || was.some((el, i) => el !== now[i]))
        changed.push(`${sel}  →  ${scoped}`);
      if (before.includes(page.own.document.documentElement) && !after.includes(page.root))
        changed.push(`${sel}  misses the root`);
    }
    expect(changed).toEqual([]);
  });

  it('adds no global name a host could clash with', () => {
    const names: string[] = [];
    sheet.walkAtRules((at) => {
      if (/keyframes$/.test(at.name) && !at.params.startsWith('limn-'))
        names.push(`@keyframes ${at.params}`);
      if (at.name === 'property' && !at.params.startsWith('--limn-'))
        names.push(`@property ${at.params}`);
      if (at.name === 'layer') {
        for (const layer of at.params.split(',')) {
          if (!/^limn(\.|$)/.test(layer.trim())) names.push(`@layer ${layer.trim()}`);
        }
      }
      if (at.name === 'font-face') {
        at.walkDecls('font-family', (d) => {
          if (!/^["']?Limn /.test(d.value)) names.push(`@font-face ${d.value}`);
        });
      }
    });
    expect([...new Set(names)]).toEqual([]);
  });
});
