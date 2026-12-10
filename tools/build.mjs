import { execFileSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { buildStyles } from './styles.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const dist = join(root, 'dist');

rmSync(dist, { recursive: true, force: true });
execFileSync(process.execPath, [join(root, 'node_modules/typescript7/bin/tsc'), '-p', join(root, 'tsconfig.build.json')], {
  cwd: root,
  stdio: 'inherit',
});

const walk = (dir) =>
  readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? walk(path) : [path];
  });

// Node ESM needs full file paths, so the `@/` alias and extensionless imports become ./x.js or ./x/index.js.
const resolveSpecifier = (file, spec) => {
  if (!spec.startsWith('@/') && !spec.startsWith('.')) return spec;
  const base = spec.startsWith('@/') ? join(dist, spec.slice(2)) : join(dirname(file), spec);
  const folder = spec === '.' || spec === '..' || spec.endsWith('/');
  const target = !folder && existsSync(`${base}.js`) ? `${base}.js` : existsSync(join(base, 'index.js')) ? join(base, 'index.js') : null;
  if (!target) throw new Error(`${relative(root, file)}: can't resolve "${spec}"`);
  const rel = relative(dirname(file), target);
  return rel.startsWith('.') ? rel : `./${rel}`;
};

const STATEMENT = /^((?:import|export)\b[^'"]*?(?:\bfrom\s*|\bimport\s+)|import\s+)(['"])([^'"]+)\2/gm;
const TYPE_IMPORT = /(\bimport\(\s*)(['"])([^'"]+)\2/g;

for (const file of walk(dist)) {
  if (!file.endsWith('.js') && !file.endsWith('.d.ts')) continue;
  const text = readFileSync(file, 'utf8');
  const fix = (_, lead, q, spec) => `${lead}${q}${resolveSpecifier(file, spec)}${q}`;
  let out = text.replace(STATEMENT, fix);
  if (file.endsWith('.d.ts')) out = out.replace(TYPE_IMPORT, fix);
  if (out !== text) writeFileSync(file, out);
}

// Bundlers forgive imports that plain Node can't resolve, so every module has to load here.
for (const file of walk(dist)) if (file.endsWith('.js')) await import(pathToFileURL(file).href);

const styles = await buildStyles(join(dist, 'styles.css'));
writeFileSync(join(dist, 'styles.css'), styles.css);
for (const asset of styles.assets) {
  mkdirSync(dirname(asset.path), { recursive: true });
  writeFileSync(asset.path, asset.contents);
}

copyFileSync(join(root, 'src/styles/fonts/OFL.txt'), join(dist, 'fonts/OFL.txt'));
mkdirSync(join(dist, 'styles'), { recursive: true });
copyFileSync(join(root, 'src/styles/limn.css'), join(dist, 'styles/limn.css'));
