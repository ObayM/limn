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
import heroAr from './snippets/hero-ar.limn?raw';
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

function Slide({ lesson, lang = 'en' }: { lesson: LessonIR | null; lang?: 'en' | 'ar' }) {
  if (!lesson) return null;
  return (
    <LocaleProvider lang={lang}>
      <div className="slide" dir={lang === 'ar' ? 'rtl' : 'ltr'} lang={lang}>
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
          A language for explaining things. Write a lesson as plain text and get slides with diagrams
          you can drag and questions that check the answer.
        </p>
        <div className="actions">
          <a className="button" href="#install">Install</a>
          <a className="text-link" href="#how">How it works</a>
        </div>
      </div>
      <div className="hero-source">
        <Editor value={source} onChange={setSource} label="Limn source of the slide" />
        {error ? <pre className="error">{error}</pre> : <p className="caption">This is the whole slide. Change any of it and the slide redraws.</p>}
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
    title: 'You write text.',
    body: 'Prose is prose. A diagram is a few lines. A question is a block with its answer. People write it, and so do AI agents.',
  },
  {
    title: 'Limn checks it and turns it into data.',
    body: 'Every name, number and answer key is checked first. What comes out is plain JSON, never code, so it is safe to show something an AI wrote.',
  },
  {
    title: 'The renderer draws the data.',
    body: 'Points you can drag, readouts that follow, questions that grade themselves. In React on the web today, and natively next.',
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
          A typo or a wrong answer key is an error with a line number, never a broken page. The message
          says what to fix, so an agent can fix its own work.
        </p>
        <p>This one has the wrong answer. Make it 6.</p>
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
          Graphs, geometry, circuits that solve themselves, molecules. Whatever the subject, it looks like
          it came out of the same good textbook.
        </p>
        <div className="segmented" role="group" aria-label="Subject">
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

const arLesson = compileAny(heroAr).lesson;

function Arabic() {
  return (
    <section className="row grid">
      <div className="row-copy">
        <h2>Arabic from day one</h2>
        <p>
          Text runs right to left, diagrams stay the right way round, and math is set the way Arabic school
          books print it. The source stays the same plain Limn.
        </p>
      </div>
      <div className="row-fragment card" data-ui>
        <Slide lesson={arLesson} lang="ar" />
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
          The compiler runs anywhere JavaScript does and needs no React. React is only there to draw the
          slides.
        </p>
        <p>Version 0.1, MIT licensed. Limn grew up inside Mathly, where it runs every lesson.</p>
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
      <p>limn: to draw something, and to describe it clearly</p>
      <nav aria-label="Links">
        <a href="https://github.com/ObayM/limn">GitHub</a>
        <a href="https://www.npmjs.com/package/@limn-lang/limn">npm</a>
      </nav>
      <p>MIT, 2026</p>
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
      <Arabic />
      <Install />
      <Footer />
    </main>
  );
}

createRoot(document.getElementById('root')!).render(<Page />);
