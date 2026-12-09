import { KEYWORDS, MATH_FNS } from '@limn-lang/limn/components/limn/limnKeywords';

const escape = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const TOKEN = /("(?:[^"\\]|\\.)*")|(\b\d+(?:\.\d+)?\b)|(\b[a-zA-Z_][a-zA-Z0-9_]*\b)/g;

export function highlight(code: string): string {
  const lines = code.split('\n').map((line) => {
    if (/^\s*>/.test(line)) return `<span class="t-prose">${escape(line)}</span>`;
    let out = '';
    let last = 0;
    for (const m of line.matchAll(TOKEN)) {
      const [tok, str, num, word] = m;
      const kind = str ? 'str' : num ? 'num' : KEYWORDS.has(word) ? 'kw' : MATH_FNS.has(word) ? 'fn' : '';
      out += escape(line.slice(last, m.index)) + (kind ? `<span class="t-${kind}">${escape(tok)}</span>` : escape(tok));
      last = m.index! + tok.length;
    }
    return out + escape(line.slice(last));
  });
  return lines.join('\n') + (code.endsWith('\n') ? ' ' : '');
}

export function Code({ code }: { code: string }) {
  return <pre className="code" dangerouslySetInnerHTML={{ __html: highlight(code) }} />;
}

export function Editor({ value, onChange, label }: { value: string; onChange: (v: string) => void; label: string }) {
  return (
    <div className="editor" data-ui>
      <div className="editor-grid">
        <pre aria-hidden="true" dangerouslySetInnerHTML={{ __html: highlight(value) }} />
        <textarea
          value={value}
          onChange={(e) => onChange(e.target.value)}
          aria-label={label}
          spellCheck={false}
          autoCapitalize="off"
          autoComplete="off"
          autoCorrect="off"
          wrap="off"
        />
      </div>
    </div>
  );
}
