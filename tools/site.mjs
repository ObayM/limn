import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'vite';

const root = fileURLToPath(new URL('..', import.meta.url));
const output = join(root, '.vercel/output');

// Vercel's Build Output API, so `vercel deploy --prebuilt` uploads this as is and never installs or builds remotely.
await build({
  configFile: join(root, 'site/vite.config.ts'),
  build: { outDir: join(output, 'static'), emptyOutDir: true },
  logLevel: 'warn',
});
mkdirSync(output, { recursive: true });
writeFileSync(join(output, 'config.json'), JSON.stringify({ version: 3 }));
