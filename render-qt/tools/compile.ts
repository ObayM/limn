import { mkdirSync, readFileSync, writeFileSync } from "fs";
import { basename, join } from "path";

const limn = await import(process.env.LIMN ?? new URL("../../dist/index.js", import.meta.url).href);
const [out, ...files] = process.argv.slice(2);
if (!out || files.length === 0) {
  console.error("usage: bun compile.ts <out-dir> <file.limn>...");
  process.exit(2);
}
mkdirSync(out, { recursive: true });

for (const file of files) {
  const name = basename(file, ".limn");
  const src = readFileSync(file, "utf8");
  const start = performance.now();
  if (/^\s*lesson\b/m.test(src)) {
    const lesson = limn.compileLesson(src);
    const ms = performance.now() - start;
    for (const slide of lesson.slides) {
      if (!slide.scene) continue;
      const path = join(out, `${name}-${slide.id}.json`);
      writeFileSync(path, JSON.stringify(slide.scene));
      console.log(`${path}\t${slide.title}`);
    }
    console.error(`${name}: lesson compiled in ${ms.toFixed(1)} ms`);
  } else {
    const scene = limn.compile(src);
    const ms = performance.now() - start;
    const path = join(out, `${name}.json`);
    writeFileSync(path, JSON.stringify(scene));
    console.log(`${path}\t`);
    console.error(`${name}: compiled in ${ms.toFixed(1)} ms`);
  }
}
