import type { TestProject } from 'vitest/node';
import { buildStyles } from '../../tools/styles.mjs';

declare module 'vitest' {
  export interface ProvidedContext {
    styles: { raw: string; css: string };
  }
}

// esbuild won't load inside jsdom, so styles.css is built here, in plain node, and handed to the tests.
export default async function setup(project: TestProject) {
  const { raw, css } = await buildStyles('/virtual/styles.css');
  project.provide('styles', { raw, css });
}
