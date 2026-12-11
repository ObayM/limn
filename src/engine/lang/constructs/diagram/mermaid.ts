export const MERMAID =
  'this is Mermaid. In Limn give each box an id and its text first, box a = "Rh− mother", then join ids with a -> b.';

export function mermaidLine(line: string): boolean {
  return (
    /^\s*(graph|flowchart)\s+(TD|TB|BT|LR|RL)\b/.test(line) ||
    /^\s*[A-Za-z_]\w*\s*(\[|\(\(|\{\{|>).*(-->|---|==>|-\.->)/.test(line) ||
    /(-->|---|==>)\s*\|/.test(line)
  );
}
