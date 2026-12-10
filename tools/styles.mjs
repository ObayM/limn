import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import postcss from 'postcss';
import tailwind from '@tailwindcss/postcss';
import { scope } from './scope.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));

const tailwindCss = {
  name: 'tailwind',
  setup(b) {
    b.onLoad({ filter: /src[\\/]styles[\\/]limn\.css$/ }, async (args) => {
      const css = `@import 'tailwindcss' source(none);\n${await readFile(args.path, 'utf8')}`;
      const result = await postcss([tailwind({ base: root })]).process(css, { from: args.path });
      return { contents: result.css, loader: 'css', resolveDir: dirname(args.path) };
    });
    b.onLoad({ filter: /katex[\\/]dist[\\/]katex\.min\.css$/ }, async (args) => {
      const css = (await readFile(args.path, 'utf8')).replace(
        /,url\([^)]*\.(?:woff|ttf)\)\s*format\("[^"]*"\)/g,
        ''
      );
      return { contents: css, loader: 'css', resolveDir: dirname(args.path) };
    });
  },
};

export async function buildStyles(outfile) {
  const result = await build({
    entryPoints: [join(root, 'src/styles/index.css')],
    bundle: true,
    minify: true,
    write: false,
    outfile,
    assetNames: 'fonts/[name]-[hash]',
    loader: { '.woff2': 'file' },
    supported: { nesting: false },
    logLevel: 'warning',
    plugins: [tailwindCss],
  });
  const sheet = result.outputFiles.find((f) => f.path === outfile);
  return {
    raw: sheet.text,
    css: scope(sheet.text),
    assets: result.outputFiles.filter((f) => f !== sheet),
  };
}
