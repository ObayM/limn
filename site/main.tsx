import { useEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { compile } from '@limn-lang/limn';
import { MiniPlayer, LocaleProvider } from '@limn-lang/limn/react';
import { compileAny } from '@limn-lang/limn/components/limn/compileAny';
import type { LessonIR } from '@limn-lang/limn';
import '@limn-lang/limn/styles.css';
import './site.css';
import { Code, Editor } from './Editor';
import hero from './snippets/hero.limn?raw';
import mistake from './snippets/mistake.limn?raw';
import circle from './snippets/circle.limn?raw';
import circuit from './snippets/circuit.limn?raw';
import molecule from './snippets/molecule.limn?raw';
import tiny from './snippets/tiny.limn?raw';

function useLive(source: string) {
  const result = useMemo(() => compileAny(source), [source]);
  const good = useRef<LessonIR | null>(result.lesson);
  if (result.lesson) good.current = result.lesson;
  return { lesson: good.current, error: result.error };
}

function Slide({ lesson }: { lesson: LessonIR | null }) {
  if (!lesson) return null;
  return (
    <LocaleProvider lang="en">
      <div className="slide">
        <MiniPlayer lesson={lesson} />
      </div>
    </LocaleProvider>
  );
}

function Hero() {
  const [source, setSource] = useState(hero);
  const { lesson, error } = useLive(source);
  return (
    <header className="hero grid">
      <div className="hero-copy">
        <h1>Limn</h1>
        <p className="lede">
          A small language for explaining things. Turn plain text into slides with diagrams you can
          drag and questions that check your answer.
        </p>
        <div className="actions">
          <a className="button" href="#install">Install</a>
          <a className="text-link" href="#how">See how it works</a>
        </div>
      </div>
      <div className="hero-source">
        <Editor value={source} onChange={setSource} label="Limn source of the slide" />
        {error ? <pre className="error">{error}</pre> : <p className="caption">That's the whole slide. Edit any line above and it updates right away.</p>}
      </div>
      <div className="hero-slide card" data-ui>
        <Slide lesson={lesson} />
      </div>
    </header>
  );
}

const pointIR = JSON.stringify(compile(tiny).objects.find((o) => o.type === 'point'), null, 2);
const tinyLesson = compileAny(tiny).lesson;

const STEPS = [
  {
    title: 'Write in plain text',
    body: 'Keep your prose, diagrams, and questions with their answers in one readable file. People write it by hand, and AI agents can generate it too.',
  },
  {
    title: 'Turn text into JSON',
    body: "The compiler checks every name, number, and answer key first. Because the output is plain data with no code to run, it's safe to display lessons an AI wrote.",
  },
  {
    title: 'Render the slides',
    body: 'A renderer turns that data into interactive diagrams with live readouts and questions that grade themselves. It runs in React on the web today, and a native one comes later.',
  },
];

function Stage({ step }: { step: number }) {
  if (step === 0) return <Code code={tiny} />;
  if (step === 1) return <pre className="code json">{pointIR}</pre>;
  return (
    <div className="card" data-ui>
      <Slide lesson={tinyLesson} />
    </div>
  );
}

function HowItWorks() {
  const [active, setActive] = useState(0);
  const blocks = useRef<(HTMLDivElement | null)[]>([]);
  useEffect(() => {
    const seen = new IntersectionObserver(
      (entries) => {
        for (const e of entries) if (e.isIntersecting) setActive(Number((e.target as HTMLElement).dataset.step));
      },
      { rootMargin: '-45% 0px -45% 0px' }
    );
    blocks.current.forEach((b) => b && seen.observe(b));
    return () => seen.disconnect();
  }, []);
  return (
    <section id="how" className="how grid">
      <h2>How it works</h2>
      <div className="how-steps">
        {STEPS.map((s, i) => (
          <div
            key={s.title}
            className={`how-step ${i === active ? 'active' : ''}`}
            data-step={i}
            ref={(el) => {
              blocks.current[i] = el;
            }}
          >
            <p className="statement">{s.title}</p>
            <p>{s.body}</p>
            <div className="how-inline">
              <Stage step={i} />
            </div>
          </div>
        ))}
      </div>
      <div className="how-stage">
        <Stage step={active} />
      </div>
    </section>
  );
}

function Mistakes() {
  const [source, setSource] = useState(mistake);
  const { lesson, error } = useLive(source);
  return (
    <section className="row grid">
      <div className="row-copy">
        <h2>Mistakes don't compile</h2>
        <p>
          Typos, unknown names, and wrong answer keys give you a line number and often a did-you-mean
          hint. An AI agent can read that message and repair its own draft.
        </p>
        <p>This example has the wrong answer. Change it to 6 to see the slide.</p>
      </div>
      <div className="row-fragment">
        <Editor value={source} onChange={setSource} label="Limn source of a question" />
        {error ? (
          <pre className="error">{error}</pre>
        ) : (
          <div className="card" data-ui>
            <Slide lesson={lesson} />
          </div>
        )}
      </div>
    </section>
  );
}

const SUBJECTS = [
  { name: 'Unit circle', source: circle },
  { name: 'Circuit', source: circuit },
  { name: 'Molecules', source: molecule },
];
const subjectLessons = SUBJECTS.map((s) => compileAny(s.source).lesson);

function Subjects() {
  const [pick, setPick] = useState(0);
  return (
    <section className="row row-flip grid">
      <div className="row-copy">
        <h2>Every subject, one look</h2>
        <p>
          One language covers graphs, geometry, circuits that solve themselves, and chemistry. Each
          diagram looks like it came from the same good textbook.
        </p>
        <div className="segmented" role="group" aria-label="Example subject">
          {SUBJECTS.map((s, i) => (
            <button key={s.name} aria-pressed={i === pick} onClick={() => setPick(i)}>
              {s.name}
            </button>
          ))}
        </div>
      </div>
      <div className="row-fragment card" data-ui>
        <Slide key={pick} lesson={subjectLessons[pick]} />
      </div>
    </section>
  );
}

const USAGE = `import { compileLesson } from '@limn-lang/limn';
import { MiniPlayer, LocaleProvider } from '@limn-lang/limn/react';
import '@limn-lang/limn/styles.css';

const lesson = compileLesson(source);

export default function Lesson() {
  return (
    <LocaleProvider lang="en">
      <MiniPlayer lesson={lesson} />
    </LocaleProvider>
  );
}`;

function Install() {
  return (
    <section id="install" className="install grid">
      <div className="install-copy">
        <h2>Install</h2>
        <p>
          The compiler runs anywhere JavaScript does, without React. You only need the React renderer
          to draw the slides.
        </p>
      </div>
      <div className="install-code">
        <pre className="code">npm install @limn-lang/limn</pre>
        <pre className="code">{USAGE}</pre>
      </div>
    </section>
  );
}

function Footer() {
  return (
    <footer className="footer">
      <p>limn: to draw something and describe it clearly</p>
      <nav aria-label="Project links">
        <a href="https://github.com/ObayM/limn">GitHub</a>
        <a href="https://www.npmjs.com/package/@limn-lang/limn">npm</a>
      </nav>
      <p>MIT license, 2026</p>
    </footer>
  );
}

function Page() {
  return (
    <main>
      <Hero />
      <HowItWorks />
      <Mistakes />
      <Subjects />
      <Install />
      <Footer />
    </main>
  );
}

createRoot(document.getElementById('root')!).render(<Page />);
