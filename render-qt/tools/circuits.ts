import { readFileSync, readdirSync, writeFileSync } from "fs";
import { join } from "path";

const root = new URL("../..", import.meta.url).pathname;
const dist = process.env.LIMN ? join(process.env.LIMN, "..") : join(root, "dist");
const limn = await import(join(dist, "index.js"));
const { solveScene } = await import(join(dist, "engine/circuit/scene.js"));
const { wholeScene, sceneViews } = await import(join(dist, "engine/ir/lesson.js"));
const out = process.argv[2];
if (!out) {
  console.error("usage: bun circuits.ts <cases.json>");
  process.exit(2);
}

const literals = (text: string) => {
  const found: string[] = [];
  for (const m of text.matchAll(/`((?:\\[\s\S]|[^`\\])*)`|'((?:\\.|[^'\\\n])*)'|"((?:\\.|[^"\\\n])*)"/g)) {
    const raw = m[1] ?? m[2] ?? m[3];
    if (m[1] !== undefined && /(^|[^\\])\$\{/.test(raw)) continue;
    found.push(raw.replace(/\\(.)/gs, (_, c) => (c === "n" ? "\n" : c === "t" ? "\t" : c)));
  }
  return found;
};

const strings = (value: unknown, into: string[] = []): string[] => {
  if (typeof value === "string") into.push(value);
  else if (Array.isArray(value)) value.forEach((v) => strings(v, into));
  else if (value && typeof value === "object") Object.values(value).forEach((v) => strings(v, into));
  return into;
};

const sources = new Map<string, string>();
const add = (origin: string, text: string) => {
  if (/\b(scene circuit|battery|resistor|lamp)\b/.test(text) && !sources.has(text)) sources.set(text, origin);
};
for (const file of ["spec/circuit.js", "docs/sections/circuit.js"])
  for (const s of strings(await import(join(dist, "engine/lang", file)))) add(file, s);
add("fixtures/circuit.limn", readFileSync(join(root, "tests/fixtures/circuit.limn"), "utf8"));
for (const dir of ["tests", "tests/components"])
  for (const name of readdirSync(join(root, dir)).filter((f) => f.startsWith("circuit-")))
    for (const s of literals(readFileSync(join(root, dir, name), "utf8"))) add(`${dir}/${name}`, s);

const isCircuit = (ir: any) => ir?.space?.type === "circuit" && ir.objects.some((o: any) => o.type === "part");
const scenesOf = (text: string): any[] => {
  const attempts = [
    () => [limn.compile(text)],
    () => [limn.compile(`scene circuit {\n  x: [-1, 9]\n  y: [-1, 5]\n${text}\n}`)],
    () => limn.compileLesson(text).slides.flatMap((s: any) => {
      const views = sceneViews(s).map((v: any) => v.ir);
      return views.filter(isCircuit).length > 1 ? [...views, wholeScene(s)] : views;
    }),
    () => limn.compileLesson(`lesson "L" {\n  slide "S" {\n${text}\n  }\n}`).slides.flatMap((s: any) => sceneViews(s).map((v: any) => v.ir)),
  ];
  for (const attempt of attempts) {
    try {
      const scenes = attempt().filter(isCircuit);
      if (scenes.length) return scenes;
    } catch {}
  }
  return [];
};

let seed = 7;
const random = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
const pick = <T,>(xs: T[]) => xs[Math.floor(random() * xs.length)];
const randomCircuit = () => {
  const n = 3 + Math.floor(random() * 5);
  const spots = Array.from({ length: n }, (_, i) => [3 + 3 * Math.cos((2 * Math.PI * i) / n), 3 + 3 * Math.sin((2 * Math.PI * i) / n)].map((v) => +v.toFixed(2)));
  const pairs = spots.map((_, i) => [i, (i + 1) % n]);
  for (let extra = Math.floor(random() * 4); extra > 0; extra--) {
    const i = Math.floor(random() * n), j = Math.floor(random() * n);
    if (i !== j && !pairs.some(([a, b]) => (a === i && b === j) || (a === j && b === i))) pairs.push([i, j]);
  }
  const lines = ["  param r = 4 { range: [0, 12] }", "  bool k = true", "  bool j = false"];
  pairs.forEach(([i, j], index) => {
    const [a, b] = random() < 0.5 ? [spots[i], spots[j]] : [spots[j], spots[i]];
    const at = `(${a[0]}, ${a[1]}) -> (${b[0]}, ${b[1]})`;
    const kind = index === 0 ? "battery" : pick(["battery", "resistor", "resistor", "lamp", "lamp", "wire", "switch", "ammeter", "voltmeter", "rheostat"]);
    const id = `P${index}`;
    lines.push(
      kind === "battery" ? `  battery ${id} = ${at} { emf: ${pick([0, 1.5, 6, 9, 12])}${random() < 0.5 ? `, rin: ${pick([0, 0.5, 2])}` : ""} }`
      : kind === "resistor" ? `  resistor ${id} = ${at} { ohm: ${pick([0, 1, 2, 4, 10])} }`
      : kind === "lamp" ? `  lamp ${id} = ${at} { ohm: ${pick([3, 6, 12])} }`
      : kind === "wire" ? `  wire ${at}`
      : kind === "switch" ? `  switch ${id} = ${at} { closed: ${pick(["k", "j"])} }`
      : kind === "rheostat" ? `  rheostat ${id} = ${at} { ohm: r }`
      : `  ${kind} ${id} = ${at}`
    );
  });
  return `scene circuit {\n  x: [-1, 7]\n  y: [-1, 7]\n${lines.join("\n")}\n}`;
};
for (let i = 0; i < 300; i++) add(`random ${i}`, randomCircuit());

const tries = (ir: any) => {
  const sets: Record<string, unknown>[] = [{}];
  const all: Record<string, unknown> = {};
  for (const [name, v] of Object.entries<any>(ir.state ?? {})) {
    if (v.type === "boolean") {
      sets.push({ [name]: !v.init });
      all[name] = !v.init;
    } else if (v.type === "enum") {
      for (const o of v.options) if (o !== v.init) sets.push({ [name]: o });
    } else {
      if (v.min != null) sets.push({ [name]: v.min });
      if (v.max != null) sets.push({ [name]: v.max });
    }
  }
  if (Object.keys(all).length > 1) sets.push(all);
  return sets;
};

const encode = (x: unknown) => (typeof x === "number" && !Number.isFinite(x) ? String(x) : x);
const cases = [];
let skipped = 0;
for (const [text, origin] of sources) {
  const scenes = scenesOf(text);
  if (!scenes.length) {
    if (/\bscene circuit\b/.test(text)) skipped++;
    continue;
  }
  for (const ir of scenes) {
    const init = Object.fromEntries(Object.entries<any>(ir.state ?? {}).map(([k, v]) => [k, v.init]));
    cases.push({
      origin,
      scene: ir,
      tries: tries(ir).map((set) => {
        const readings = solveScene(ir.objects, { ...init, ...set }).scope;
        return { set, expect: Object.fromEntries(Object.entries(readings).map(([k, v]) => [k, encode(v)])) };
      }),
    });
  }
}
writeFileSync(out, JSON.stringify(cases));
console.log(`${cases.length} scenes from ${new Set(cases.map((c) => c.origin)).size} sources, ${skipped} circuit snippets that don't compile on their own`);
