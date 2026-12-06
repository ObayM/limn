// Renames Prism to Limn across the repo: file contents first, then paths (git mv when tracked).
// Safe to re-run, and meant to be re-run after importing newer engine commits from Mathly.
// `prisma` (the ORM) and words like `prismatic` never match. A lowercase `prism` standing alone
// as a word could be the optical or geometric one, so it and anything else left is listed instead.
import { execFileSync } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  renameSync,
  rmdirSync,
  writeFileSync,
} from 'node:fs';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const self = 'tools/rename.mjs';

const RULES = [
  [/(?<![A-Za-z])PRISM(?![A-Za-z])/g, 'LIMN'],
  [/Prism(?![a-z])/g, 'Limn'],
  [/(?<=[/.'"`@_-])prism(?![a-z])/g, 'limn'],
  [/\bprism(?=[A-Z_/'"`-])/g, 'limn'],
];
const LEFT = /prism(?!a)/i;

const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8' });
const rename = (text) => RULES.reduce((t, [re, to]) => t.replace(re, to), text);

const tracked = new Set(git('ls-files', '-z').split('\0').filter(Boolean));
const files = git('ls-files', '-z', '-co', '--exclude-standard')
  .split('\0')
  .filter((f) => f && f !== self && existsSync(`${root}/${f}`))
  .sort();

let edited = 0;
const left = [];
for (const f of files) {
  const buf = readFileSync(`${root}/${f}`);
  if (buf.includes(0)) continue;
  const text = buf.toString('utf8');
  const next = rename(text);
  if (next !== text) {
    writeFileSync(`${root}/${f}`, next);
    edited++;
  }
  next.split('\n').forEach((line, i) => {
    if (LEFT.test(line)) left.push(`${f}:${i + 1}: ${line.trim()}`);
  });
}

let moved = 0;
for (const f of files) {
  const to = rename(f);
  if (to === f) continue;
  mkdirSync(dirname(`${root}/${to}`), { recursive: true });
  if (tracked.has(f)) git('mv', f, to);
  else renameSync(`${root}/${f}`, `${root}/${to}`);
  moved++;
  for (let d = dirname(f); d !== '.' && readdirSync(`${root}/${d}`).length === 0; d = dirname(d))
    rmdirSync(`${root}/${d}`);
}

console.log(`${edited} files edited, ${moved} paths moved`);
if (left.length) {
  console.log('left alone, check by hand:');
  for (const l of left) console.log(`  ${l}`);
}
