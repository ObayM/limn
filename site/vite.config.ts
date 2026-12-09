import { defineConfig } from 'vite';
import { fileURLToPath } from 'node:url';

const dist = (file: string) => fileURLToPath(new URL(`../dist/${file}`, import.meta.url));

export default defineConfig({
  root: fileURLToPath(new URL('.', import.meta.url)),
  base: './',
  resolve: {
    alias: [
      { find: /^@limn-lang\/limn$/, replacement: dist('index.js') },
      { find: /^@limn-lang\/limn\/react$/, replacement: dist('react.js') },
      { find: /^@limn-lang\/limn\/styles\.css$/, replacement: dist('styles.css') },
      { find: /^@limn-lang\/limn\/(.+)$/, replacement: dist('$1.js') },
    ],
  },
});
