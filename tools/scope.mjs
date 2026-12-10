import postcss from 'postcss';

export const ROOT = 'limn-root';
const SCOPE = `:where(.${ROOT},.${ROOT} *)`;

function eachTop(s, visit) {
  let depth = 0;
  let quote = null;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === '\\') i++;
    else if (quote) quote = c === quote ? null : quote;
    else if (c === '"' || c === "'") quote = c;
    else if (c === '(' || c === '[') depth++;
    else if (c === ')' || c === ']') depth--;
    else if (depth === 0) visit(c, i);
  }
}

// Every selector ends up matching only a Limn root or what's inside it. The page root (:root, :host, html)
// becomes the Limn root, and anything else gets :where(.limn-root, .limn-root *) on the element it styles,
// which adds no specificity, so the cascade inside Limn stays exactly as it was.
export function scopeSelector(selector) {
  const sel = selector.trim();
  const parts = [];
  let start = 0;
  eachTop(sel, (c, i) => {
    if (!/[\s>+~]/.test(c)) return;
    if (i > start) parts.push([start, i]);
    start = i + 1;
  });
  if (sel.length > start) parts.push([start, sel.length]);

  let out = sel;
  for (let p = parts.length - 1; p >= 0; p--) {
    const [a, b] = parts[p];
    const compound = sel.slice(a, b);
    if (/^body(?![\w-])/i.test(compound)) {
      if (compound === sel) return null;
      throw new Error(`styles: no Limn root for "${selector}"`);
    }
    let mapped = compound.replace(/^html(?![\w-])/i, `:where(.${ROOT})`);
    const roots = [];
    eachTop(mapped, (c, i) => {
      if (c === ':' && /^:(?:root|host)(?![\w-])/i.test(mapped.slice(i))) roots.push(i);
    });
    for (const i of roots.reverse()) mapped = `${mapped.slice(0, i)}.${ROOT}${mapped.slice(i + 5)}`;
    if (mapped === compound && p === parts.length - 1) {
      let at = compound.length;
      eachTop(compound, (c, i) => {
        if (
          c === ':' &&
          i < at &&
          /^::|^:(?:before|after|first-line|first-letter)(?![\w-])/i.test(compound.slice(i))
        )
          at = i;
      });
      mapped = compound.slice(0, at) + SCOPE + compound.slice(at);
    }
    out = out.slice(0, a) + mapped + out.slice(b);
  }
  return out;
}

const literal = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// Keyframes, font families, registered properties and layers are global to the page, so each gets a Limn
// name that can't collide with the host's own.
export function scope(css) {
  const sheet = postcss.parse(css);
  const keyframes = [];
  const families = new Set();
  sheet.walkAtRules((at) => {
    if (/keyframes$/i.test(at.name)) keyframes.push(at.params);
    if (at.name === 'font-face')
      at.walkDecls('font-family', (d) => families.add(d.value.replace(/^["']|["']$/g, '')));
  });

  sheet.walkRules((rule) => {
    if (/keyframes$/i.test(rule.parent?.name ?? '')) return;
    const selectors = rule.selectors.map(scopeSelector).filter((s) => s !== null);
    if (selectors.length) rule.selectors = [...new Set(selectors)];
    else rule.remove();
  });

  sheet.walkAtRules((at) => {
    if (/keyframes$/i.test(at.name)) at.params = `limn-${at.params}`;
    else if (at.name === 'layer')
      at.params = at.params
        .split(',')
        .map((name) => `limn.${name.trim()}`)
        .join(',');
    else if (at.name === 'property') at.params = at.params.replace(/^--tw-/, '--limn-tw-');
  });

  const animation = keyframes.map((name) => [
    new RegExp(`(?<![\\w-])${literal(name)}(?![\\w-])`, 'g'),
    `limn-${name}`,
  ]);
  const font = [...families].map((name) => [
    new RegExp(`(["'])${literal(name)}\\1|(?<![\\w"'-])${literal(name)}(?![\\w-])`, 'g'),
    `"Limn ${name}"`,
  ]);
  sheet.walkDecls((decl) => {
    decl.prop = decl.prop.replace(/^--tw-/, '--limn-tw-');
    let value = decl.value.replaceAll('--tw-', '--limn-tw-');
    const custom = decl.prop.startsWith('--');
    if (custom || /^(-webkit-)?animation(-name)?$/i.test(decl.prop)) {
      for (const [pattern, name] of animation) value = value.replace(pattern, name);
    }
    if (custom || /^font(-family)?$/i.test(decl.prop)) {
      for (const [pattern, name] of font) value = value.replace(pattern, name);
    }
    decl.value = value;
  });

  return sheet.toString();
}
