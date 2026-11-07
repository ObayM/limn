const RELATION_CMDS = new Set([
  'le',
  'leq',
  'ge',
  'geq',
  'lt',
  'gt',
  'ne',
  'neq',
  'approx',
  'equiv',
  'Rightarrow',
  'Leftrightarrow',
  'implies',
  'iff',
]);

export type Relation = { lhs: string; rel: string; rhs: string };

const TRAILING_SPACE = /\\(?:[ ,;:!]|q?quad(?![a-zA-Z]))\s*$/;

function trimSpacing(tex: string): string {
  let out = tex.trimStart();
  for (;;) {
    const m = TRAILING_SPACE.exec(out);
    if (!m) return out.trimEnd();
    let slashes = 0;
    while (out[m.index - 1 - slashes] === '\\') slashes++;
    if (slashes % 2) return out.trimEnd();
    out = out.slice(0, m.index);
  }
}

export function splitRelation(tex: string): Relation | null {
  let depth = 0;
  for (let i = 0; i < tex.length; i++) {
    const c = tex[i];
    if (c === '\\') {
      const name = /^[a-zA-Z]+/.exec(tex.slice(i + 1))?.[0];
      if (!name) {
        i++;
        continue;
      }
      if (name === 'begin') depth++;
      else if (name === 'end') depth--;
      else if (depth === 0 && RELATION_CMDS.has(name))
        return {
          lhs: trimSpacing(tex.slice(0, i)),
          rel: `\\${name}`,
          rhs: tex.slice(i + 1 + name.length).trim(),
        };
      i += name.length;
    } else if (c === '{') depth++;
    else if (c === '}') depth--;
    else if (depth === 0 && (c === '=' || c === '<' || c === '>'))
      return { lhs: trimSpacing(tex.slice(0, i)), rel: c, rhs: tex.slice(i + 1).trim() };
  }
  return null;
}

const NEW_MARK = /\\new(?![a-zA-Z])\s*/g;

export function lowerNew(tex: string): string | null {
  let braced = true;
  const out = tex.replace(NEW_MARK, (mark: string, at: number) => {
    if (tex[at + mark.length] !== '{') braced = false;
    return '\\textcolor{primary}';
  });
  return braced ? out : null;
}
