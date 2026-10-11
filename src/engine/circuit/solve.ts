export type CircuitElement =
  | { id: string; kind: 'wire' | 'open'; a: string; b: string }
  | { id: string; kind: 'resistor'; a: string; b: string; ohm: number }
  | { id: string; kind: 'battery'; a: string; b: string; emf: number; rin?: number };

export interface CircuitSolution {
  V: Record<string, number>;
  I: Record<string, number>;
  short: boolean;
}

type Branch =
  | { e: CircuitElement; type: 'wire' | 'open' }
  | { e: CircuitElement; type: 'resistor'; g: number }
  | { e: CircuitElement; type: 'battery'; emf: number; rin: number };

type Battery = Extract<Branch, { type: 'battery' }>;

const finitePositive = (x: number | undefined): x is number =>
  x !== undefined && x > 0 && Number.isFinite(x);

function classify(e: CircuitElement): Branch {
  if (e.kind === 'resistor') {
    if (e.ohm === 0) return { e, type: 'wire' };
    return finitePositive(e.ohm) ? { e, type: 'resistor', g: 1 / e.ohm } : { e, type: 'open' };
  }
  if (e.kind === 'battery') {
    const emf = Number.isFinite(e.emf) ? e.emf : 0;
    const rin = finitePositive(e.rin) ? e.rin : 0;
    return emf === 0 && rin === 0 ? { e, type: 'wire' } : { e, type: 'battery', emf, rin };
  }
  return { e, type: e.kind };
}

function solveLinear(m: number[][]): number[] | null {
  const n = m.length;
  let scale = 0;
  for (const row of m) for (let k = 0; k < n; k++) scale = Math.max(scale, Math.abs(row[k]));
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(m[r][c]) > Math.abs(m[p][c])) p = r;
    if (Math.abs(m[p][c]) <= scale * 1e-13) return null;
    [m[c], m[p]] = [m[p], m[c]];
    for (let r = 0; r < n; r++) {
      if (r === c) continue;
      const f = m[r][c] / m[c][c];
      if (f !== 0) for (let k = c; k <= n; k++) m[r][k] -= f * m[c][k];
    }
  }
  return m.map((row, i) => row[n] / row[i]);
}

const zeros = (rows: number, cols: number) =>
  Array.from({ length: rows }, () => new Array<number>(cols).fill(0));

export function solveCircuit(elements: CircuitElement[]): CircuitSolution {
  const branches = elements.map(classify);
  const nodes = [...new Set(elements.flatMap((e) => [e.a, e.b]))];

  const parent = new Map(nodes.map((n) => [n, n]));
  const find = (n: string): string => {
    let root = n;
    while (parent.get(root) !== root) root = parent.get(root)!;
    parent.set(n, root);
    return root;
  };
  for (const br of branches) if (br.type === 'wire') parent.set(find(br.e.a), find(br.e.b));

  const batteries = branches.filter((br): br is Battery => br.type === 'battery');
  const shorted = (): CircuitSolution => ({
    V: Object.fromEntries(nodes.map((n) => [n, NaN])),
    I: Object.fromEntries(elements.map((e) => [e.id, NaN])),
    short: true,
  });
  if (batteries.some((b) => b.rin === 0 && find(b.e.a) === find(b.e.b))) return shorted();

  const adj = new Map<string, string[]>();
  const link = (x: string, y: string) => adj.set(x, [...(adj.get(x) ?? []), y]);
  for (const br of branches) {
    if (br.type !== 'resistor' && br.type !== 'battery') continue;
    link(find(br.e.a), find(br.e.b));
    link(find(br.e.b), find(br.e.a));
  }

  const reference = new Map<string, string>();
  for (const bat of batteries) {
    const root = find(bat.e.b);
    if (reference.has(root)) continue;
    reference.set(root, root);
    const stack = [root];
    while (stack.length) {
      for (const next of adj.get(stack.pop()!) ?? []) {
        if (reference.has(next)) continue;
        reference.set(next, root);
        stack.push(next);
      }
    }
  }

  const col = new Map<string, number>();
  for (const [s, root] of reference) if (s !== root) col.set(s, col.size);
  const nv = col.size;
  const size = nv + batteries.length;
  const m = zeros(size, size + 1);

  for (const br of branches) {
    const a = col.get(find(br.e.a));
    const b = col.get(find(br.e.b));
    if (br.type === 'resistor') {
      if (a !== undefined) m[a][a] += br.g;
      if (b !== undefined) m[b][b] += br.g;
      if (a !== undefined && b !== undefined) {
        m[a][b] -= br.g;
        m[b][a] -= br.g;
      }
    }
  }
  batteries.forEach((bat, k) => {
    const row = nv + k;
    const a = col.get(find(bat.e.a));
    const b = col.get(find(bat.e.b));
    if (a !== undefined) {
      m[a][row] += 1;
      m[row][a] += 1;
    }
    if (b !== undefined) {
      m[b][row] -= 1;
      m[row][b] -= 1;
    }
    m[row][row] -= bat.rin;
    m[row][size] = bat.emf;
  });

  const x = solveLinear(m);
  if (!x) return shorted();

  const potential = (n: string) => {
    const s = find(n);
    if (!reference.has(s)) return NaN;
    const c = col.get(s);
    return c === undefined ? 0 : x[c];
  };
  const V: Record<string, number> = Object.fromEntries(nodes.map((n) => [n, potential(n)]));
  const I: Record<string, number> = Object.fromEntries(elements.map((e) => [e.id, 0]));

  const leaving = new Map<string, number>();
  const flow = (br: Branch, current: number) => {
    I[br.e.id] = current;
    leaving.set(br.e.a, (leaving.get(br.e.a) ?? 0) + current);
    leaving.set(br.e.b, (leaving.get(br.e.b) ?? 0) - current);
  };
  for (const br of branches) {
    if (br.type === 'resistor' && reference.has(find(br.e.a)))
      flow(br, (V[br.e.a] - V[br.e.b]) * br.g);
  }
  batteries.forEach((bat, k) => flow(bat, x[nv + k]));

  const groups = new Map<string, string[]>();
  for (const n of nodes) {
    const s = find(n);
    if (reference.has(s)) groups.set(s, [...(groups.get(s) ?? []), n]);
  }
  for (const [s, group] of groups) {
    if (group.length < 2) continue;
    const idx = new Map(group.slice(1).map((n, i) => [n, i]));
    const lap = zeros(idx.size, idx.size + 1);
    const wires = branches.filter((br) => br.type === 'wire' && find(br.e.a) === s);
    for (const w of wires) {
      const a = idx.get(w.e.a);
      const b = idx.get(w.e.b);
      if (a !== undefined) lap[a][a] += 1;
      if (b !== undefined) lap[b][b] += 1;
      if (a !== undefined && b !== undefined) {
        lap[a][b] -= 1;
        lap[b][a] -= 1;
      }
    }
    for (const [n, i] of idx) lap[i][idx.size] = -(leaving.get(n) ?? 0);
    const phi = solveLinear(lap) ?? new Array<number>(idx.size).fill(0);
    const at = (n: string) => {
      const i = idx.get(n);
      return i === undefined ? 0 : phi[i];
    };
    for (const w of wires) I[w.e.id] = at(w.e.a) - at(w.e.b);
  }

  return { V, I, short: false };
}
