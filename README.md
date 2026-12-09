<h1 align="center">
  <img src="site/public/favicon.svg" alt="Limn logo" width="110" />
  <br />
  Limn
</h1>
<h3 align="center">A language for explaining things</h3>
<div align="center">
  <a href="https://limn.obayy.dev"><img alt="Website" src="https://img.shields.io/badge/web-limn.obayy.dev-2f5fd6?style=flat"></a>
  <a href="https://www.npmjs.com/package/@limn-lang/limn"><img alt="npm version" src="https://img.shields.io/npm/v/@limn-lang/limn?style=flat&logo=npm&label=npm"></a>
  <a href="https://github.com/ObayM/limn/stargazers"><img alt="GitHub Stars" src="https://img.shields.io/github/stars/ObayM/limn?style=flat&logo=github&label=Stars&color=yellow"></a>
  <a href="LICENSE"><img alt="License" src="https://img.shields.io/github/license/ObayM/limn?style=flat&label=License"></a>
</div>

<br />

<img src="assets/hero.png" alt="A Limn lesson next to the slide it draws" />

If you ask an AI model to explain something in HTML 10 times, you'd get 10 different styles, Every Limn lesson looks like a page with the same style, and even less tokens!

A person or an AI agent writes a lesson as plain text. The compiler checks it and turns it into plain JSON, and a renderer draws that as slides with diagrams you can drag and exercises that really check the answer.

## Features

- **Interactive diagrams**: graphs and functions, geometry, number lines, 3D, DC circuits that solve themselves, magnets and field lines, molecules, reactions, and orbitals. Points drag, sliders and toggles can drive anything, and text in a slide can read live values from the diagram.
- **Teaching built in**: goals, hints, worked answers, and 13 exercise kinds (quiz, numeric, build, hotspot, sketch, match, order, sort, table, moves, essay, name, and configuration). Your app knows what the learner actually did.
- **Safe for AI**: lessons compile to plain JSON validated against a Zod schema. Nothing is ever `eval`'d or run as code, so it's safe to render content an AI wrote.

> [!TIP]
> Don't use React? The compiler runs anywhere JavaScript runs and doesn't need React. The renderer today is React (web), but a native renderer is coming soon!

## Install

Limn is at version 0.1, so it's early and the API may still change. React 19 is a peer dependency if you use the renderer.

```sh
npm install @limn-lang/limn
```

Compile a lesson:

```js
import { compileLesson } from '@limn-lang/limn';

const lesson = compileLesson(source);
```

Render it in React:

```jsx
import { MiniPlayer, LocaleProvider } from '@limn-lang/limn/react';
import '@limn-lang/limn/styles.css';

<LocaleProvider lang="en">
  <MiniPlayer lesson={lesson} />
</LocaleProvider>
```

Already on Tailwind v4? Import the source stylesheet into yours instead, so there's one Tailwind build. It leaves out the reset, KaTeX's CSS and the fonts, so load `katex/dist/katex.min.css` yourself and set `--font-head`, `--font-body`, `--font-code` and `--font-math` if you want the same faces.

```css
@import 'tailwindcss';
@import '@limn-lang/limn/tailwind.css';
```

## How it works

The compiler checks plain text and turns it into plain JSON validated against a Zod schema. The runtime handles scene state, drags, and answer checking with no React dependency, and the SVG renderer draws the slides inside React components.

## Example

One slide: a curve you drag a point along, a dashed tangent and a live "slope = ..." label that follow it, and a question with a hint and a worked answer.

```limn
lesson "The slope of a curve" {
  slide "Touch the curve" {
    id: "touch"
    > Drag the point. The dashed line touches
    > $f(x) = x^2$ at one spot, and its slope
    > is the derivative there.

    scene plane {
      x: [-4, 4]
      y: [-2, 10]
      grid
      axes
      param t = 1 { range: [-3, 3] }
      curve f = x^2 { color: primary }
      point p = (t, t^2) { drag: x -> t, color: accent }
      line tangent { through: p, slope: 2*t, style: dashed }
      label at (t, t^2 + 1) = "slope = ${2*t}"
    }

    numeric {
      ask "What is the slope at $x = 3$?"
      answer: 6
      expect: 2*3
      hint "Drag the point to $x = 3$."
      ! "The slope of $x^2$ is $2x$, so it's $6$."
    }
  }
}
```

## Errors

Mistakes are compile errors with a line number and often a did-you-mean, written so an agent can fix its own output without reading the docs. Change `answer: 6` to `answer: 7` in the example above and the compiler prints:

```text
23 |       expect: 2*3
   | line 23: expect: works out to 6, but the answer is 7, so one of them is wrong
```

## Development

```text
src/engine/lang       compiler: parser, checks, error messages
src/engine/lang/spec  every construct, declared once (docs and highlighting come from here)
src/engine/ir         the IR types and its Zod schema
src/engine/runtime    scene state, drags, answer checking (no React)
src/engine/renderers  SVG renderer
src/components        React components (MiniPlayer, slides, exercises)
src/styles            stylesheet and fonts
site/                 limn.obayy.dev
tests/                vitest suites
```

```sh
npm install
npm test
npm run typecheck
npm run build   # package into dist/
npm run site    # builds the website
```

## License

[MIT](LICENSE)
