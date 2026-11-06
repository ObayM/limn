import { ELEMENTS } from './elements';

export class OrbitalError extends Error {
  constructor(
    message: string,
    public column = 0
  ) {
    super(message);
  }
}

export const SYMBOLS = ELEMENTS.slice(0, 36);

const SIZE: Record<string, number> = { s: 1, p: 3, d: 5 };
const LETTERS = 'spd';
const SUP = '⁰¹²³⁴⁵⁶⁷⁸⁹';

export interface Shell {
  name: string;
  n: number;
  l: number;
  size: number;
}

export function shellOf(name: string): Shell | null {
  const m = /^([1-7])([spd])$/.exec(name);
  if (!m) return null;
  const n = Number(m[1]);
  const l = LETTERS.indexOf(m[2]);
  if (l >= n) return null;
  return { name, n, l, size: SIZE[m[2]] };
}

const byEnergy = (a: Shell, b: Shell) => a.n + a.l - (b.n + b.l) || a.n - b.n;
const AUFBAU = ['1s', '2s', '2p', '3s', '3p', '4s', '3d', '4p', '5s', '4d', '5p']
  .map((n) => shellOf(n)!)
  .sort(byEnergy);
const NOBLE: [string, string[]][] = [
  ['Kr', ['1s', '2s', '2p', '3s', '3p', '4s', '3d', '4p']],
  ['Ar', ['1s', '2s', '2p', '3s', '3p']],
  ['Ne', ['1s', '2s', '2p']],
  ['He', ['1s']],
];

export const ARROW = { tail: 0.16, head: 0.84, left: 0.32, right: 0.68, middle: 0.5 };

export type Config = Record<string, number>;

export interface Species {
  symbol: string;
  z: number;
  charge: number;
  text: string;
}

export function parseSpecies(text: string): Species {
  const m = /^([A-Z][a-z]?)(?:(\d*)([+-]))?$/.exec(text.trim());
  if (!m)
    throw new OrbitalError(
      `"${text}" is not a species: write a symbol and a charge, like Fe, Fe3+ or O2-`
    );
  const z = SYMBOLS.indexOf(m[1]) + 1;
  if (!z)
    throw new OrbitalError(
      `no element "${m[1]}" here: orbitals knows H to Kr (atomic number 1 to 36)`
    );
  const size = m[3] ? Number(m[2] || 1) : 0;
  const charge = m[3] === '-' ? -size : size;
  if (m[3] && size === 0) throw new OrbitalError(`"${text}" has a charge of zero: leave it off`);
  if (z - charge < 0)
    throw new OrbitalError(`${m[1]} has only ${z} electrons, so it cannot lose ${charge}`);
  return { symbol: m[1], z, charge, text: text.trim() };
}

const EXCEPTIONS: Record<number, Config> = {
  24: { '4s': 1, '3d': 5 },
  29: { '4s': 1, '3d': 10 },
};

function ground(z: number): Config {
  const cfg: Config = {};
  let left = z;
  for (const sh of AUFBAU) {
    if (left <= 0) break;
    const put = Math.min(left, sh.size * 2);
    cfg[sh.name] = put;
    left -= put;
  }
  if (EXCEPTIONS[z]) Object.assign(cfg, EXCEPTIONS[z]);
  return cfg;
}

const ionOrder = (a: Shell, b: Shell) => b.n - a.n || b.l - a.l;

export function configOf(sp: Species): Config {
  const cfg = ground(sp.z);
  let move = Math.abs(sp.charge);
  if (sp.charge > 0) {
    const shells = Object.keys(cfg)
      .map((n) => shellOf(n)!)
      .sort(ionOrder);
    for (const sh of shells) {
      const take = Math.min(move, cfg[sh.name]);
      cfg[sh.name] -= take;
      move -= take;
    }
  } else if (sp.charge < 0) {
    for (const sh of AUFBAU) {
      const room = sh.size * 2 - (cfg[sh.name] ?? 0);
      const put = Math.min(move, room);
      if (put > 0) cfg[sh.name] = (cfg[sh.name] ?? 0) + put;
      move -= put;
    }
  }
  for (const k of Object.keys(cfg)) if (!cfg[k]) delete cfg[k];
  return cfg;
}

const full = (cfg: Config, name: string) => (cfg[name] ?? 0) === shellOf(name)!.size * 2;

function coreFor(cfg: Config, hidden: (name: string) => boolean): [string, string[]] | null {
  for (const [sym, prefix] of NOBLE)
    if (prefix.every((n) => full(cfg, n) && hidden(n))) return [sym, prefix];
  return null;
}

export function defaultShow(sp: Species, cfg: Config): string[] {
  if (sp.z >= 19) return ['4s', '3d', ...((cfg['4p'] ?? 0) > 0 ? ['4p'] : [])];
  const held = Object.keys(cfg).map((n) => shellOf(n)!);
  if (!held.length) return ['1s'];
  const top = Math.max(...held.map((s) => s.n));
  return held
    .filter((s) => s.n === top)
    .sort(byEnergy)
    .map((s) => s.name);
}

export function sortShown(names: string[]): string[] {
  return names
    .map((n) => shellOf(n)!)
    .sort(byEnergy)
    .map((s) => s.name);
}

export type Cell = '0' | '1' | '2' | 'd';

export function hund(count: number, size: number): Cell[] {
  const ups = Math.min(count, size);
  return Array.from({ length: size }, (_, i): Cell => {
    const down = i < count - ups;
    return i < ups ? (down ? '2' : '1') : '0';
  });
}

export function parsePattern(text: string): Map<string, Cell[]> {
  const out = new Map<string, Cell[]>();
  let col = 0;
  for (const token of text.split(/(\s+)/)) {
    const at = col;
    col += token.length;
    if (!token.trim()) continue;
    const m = /^([^:]+):(.*)$/.exec(token);
    if (!m) throw new OrbitalError(`boxes: "${token}" should look like 3d:22000`, at);
    const sh = shellOf(m[1]);
    if (!sh) throw new OrbitalError(`boxes: "${m[1]}" is not a subshell (1s, 2p, 3d ...)`, at);
    if (out.has(m[1])) throw new OrbitalError(`boxes: ${m[1]} is written twice`, at);
    if (!/^[012d]*$/.test(m[2]))
      throw new OrbitalError(
        `boxes: ${m[1]} takes 0 (empty), 1 (up), 2 (pair) or d (down) for each box`,
        at + m[1].length + 1
      );
    if (m[2].length !== sh.size)
      throw new OrbitalError(
        `boxes: ${m[1]} has ${sh.size} box${sh.size > 1 ? 'es' : ''}, but ${m[2].length} ${m[2].length === 1 ? 'is' : 'are'} written`,
        at + m[1].length + 1
      );
    out.set(m[1], [...m[2]] as Cell[]);
  }
  if (!out.size) throw new OrbitalError('boxes: write at least one subshell, like 3d:22000');
  return out;
}

export interface Electron {
  box: number;
  up: boolean;
  fill: number;
  ion: number;
}

export interface ShellView {
  shell: Shell;
  cells: Cell[];
  electrons: Electron[];
}

export interface Diagram {
  shells: ShellView[];
  core: string | null;
  total: number;
}

export function diagram(
  sp: Species,
  show: string[],
  pattern: Map<string, Cell[]> | null,
  withCore: boolean
): Diagram {
  const cfg = configOf(sp);
  const names = sortShown(show);
  const ionAt = new Map<string, number>();
  let offset = 0;
  for (const sh of Object.keys(cfg)
    .map((n) => shellOf(n)!)
    .sort(ionOrder)) {
    ionAt.set(sh.name, offset);
    offset += cfg[sh.name];
  }
  let filled = 0;
  const shells = names.map((name): ShellView => {
    const shell = shellOf(name)!;
    const held = pattern?.get(name);
    const cells = held ?? hund(cfg[name] ?? 0, shell.size);
    const ups: Electron[] = [];
    const downs: Electron[] = [];
    cells.forEach((c, box) => {
      if (c === '1' || c === '2') ups.push({ box, up: true, fill: 0, ion: 0 });
      if (c === '2' || c === 'd') downs.push({ box, up: false, fill: 0, ion: 0 });
    });
    const order = [...ups, ...downs];
    const base = ionAt.get(name) ?? 0;
    order.forEach((e, j) => {
      e.fill = filled + j;
      e.ion = base + (order.length - 1 - j);
    });
    filled += order.length;
    return { shell, cells, electrons: order };
  });
  const hidden = (n: string) => !names.includes(n);
  const core = withCore ? coreFor(configOf(sp), hidden) : null;
  return { shells, core: core ? core[0] : null, total: filled };
}

const sup = (n: number) => [...String(n)].map((d) => SUP[+d]).join('');

export interface ConfigParts {
  core: string | null;
  shells: { name: string; count: number; index: number }[];
}

export function configParts(sp: Species): ConfigParts {
  const cfg = configOf(sp);
  const have = AUFBAU.filter((s) => cfg[s.name]);
  let core: [string, string[]] | null = null;
  for (const c of NOBLE) {
    if (!c[1].every((n) => full(cfg, n))) continue;
    if (have.some((s) => !c[1].includes(s.name)) || sp.charge !== 0) {
      core = c;
      break;
    }
  }
  return {
    core: core ? core[0] : null,
    shells: have
      .filter((s) => !core || !core[1].includes(s.name))
      .map((s) => ({ name: s.name, count: cfg[s.name], index: AUFBAU.indexOf(s) })),
  };
}

export function shellTermText(count: number, index: number, tex: boolean, apart: boolean): string {
  const n = Math.round(count);
  const shell = AUFBAU[index];
  if (!(n > 0) || !shell) return '';
  const body = tex ? `${shell.name}^${n > 9 ? `{${n}}` : n}` : `${shell.name}${sup(n)}`;
  return apart ? (tex ? ',\\ ' : ' ') + body : body;
}

export function configText(sp: Species, tex: boolean): string {
  const { core, shells } = configParts(sp);
  const parts = shells.map((s) => shellTermText(s.count, s.index, tex, false));
  if (core) parts.unshift(`[${core}]`);
  return tex ? `\\mathrm{${parts.join(',\\ ')}}` : parts.join(' ');
}

export function unpaired(sp: Species): number {
  const cfg = configOf(sp);
  return Object.keys(cfg).reduce((t, name) => {
    const k = shellOf(name)!.size;
    const m = cfg[name];
    return t + (m <= k ? m : 2 * k - m);
  }, 0);
}

export function momentValue(sp: Species): number {
  const n = unpaired(sp);
  return Math.sqrt(n * (n + 2));
}

export function moment(sp: Species): string {
  return momentValue(sp).toFixed(2);
}
