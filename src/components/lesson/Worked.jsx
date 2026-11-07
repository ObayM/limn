'use client';
import { useLayoutEffect, useRef, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { useMathNotation } from '@/engine/artex/context';
import { splitRelation } from '@/engine/worked';
import { workedShown } from '@/engine/runtime/beats';
import { useLocale, useT } from '@/components/i18n/LocaleProvider';
import { isRtl } from '@/lib/locale';
import Button from '@/components/ui/Button';
import RichText from './RichText';
import { appear, cued } from './reveal';

const math = (tex) => `$$${tex}$$`;
const cell = 'block text-neutral-900 [font-size:calc(var(--ladder-fit,1)*1em)]';
const slot = 'read-md @lg:read';

function Line({ tex, dir }) {
  const parts = splitRelation(tex);
  if (!parts)
    return (
      <div dir={dir} data-line className="col-span-3 grid">
        <div data-cell="whole" className={`${slot} justify-self-start`}>
          <RichText className={cell}>{math(tex)}</RichText>
        </div>
      </div>
    );
  return (
    <div dir={dir} data-line className="col-span-3 grid grid-cols-subgrid items-baseline">
      <div data-cell="lhs" className={`${slot} justify-self-end`}>
        {parts.lhs && <RichText className={cell}>{math(parts.lhs)}</RichText>}
      </div>
      <div data-cell="rel" className={`${slot} justify-self-center px-[0.3rem]`}>
        <RichText className={cell}>{math(parts.rel)}</RichText>
      </div>
      <div data-cell="rhs" className={`${slot} justify-self-start`}>
        {parts.rhs && <RichText className={cell}>{math(parts.rhs)}</RichText>}
      </div>
    </div>
  );
}

const detailClass = 'mt-3 border-s border-neutral-200 ps-4';

function Step({ step, dir, className, open: driven = undefined }) {
  const t = useT();
  const textDir = isRtl(useLocale()) ? 'rtl' : 'ltr';
  const [open, setOpen] = useState(false);
  return (
    <li className={`col-span-full grid grid-cols-subgrid items-baseline gap-y-1 ${className}`}>
      <Line tex={step.tex} dir={dir} />
      {step.why && (
        <div
          dir={textDir}
          className="read-sm scroll-quiet col-span-full block text-neutral-500 [overflow-wrap:anywhere] @2xl:col-span-1 @2xl:ps-8"
        >
          <RichText>{step.why}</RichText>
        </div>
      )}
      {step.detail && (
        <div dir={textDir} className="col-span-full">
          {driven === undefined ? (
            <>
              <button
                type="button"
                aria-expanded={open}
                onClick={() => setOpen((was) => !was)}
                className="flex items-center gap-1 text-xs font-semibold text-primary-500 transition-colors hover:text-primary-600"
              >
                <ChevronDown
                  className={`h-3.5 w-3.5 transition-transform ${open ? 'rotate-180' : ''}`}
                />
                {open ? t('worked.hideDetail') : t('worked.detail')}
              </button>
              {open && (
                <Steps
                  steps={step.detail}
                  dir={dir}
                  className={`${detailClass} animate-fade-in-up`}
                />
              )}
            </>
          ) : (
            <Steps steps={step.detail} dir={dir} className={`${detailClass} ${appear(driven)}`} />
          )}
        </div>
      )}
    </li>
  );
}

const stepCue = (shown, i) => {
  if (!shown) return i > 0 ? 'animate-fade-in-up' : '';
  if (i >= shown.steps) return 'invisible';
  return i > 0 ? 'animate-reveal' : '';
};

const MIN_FIT = 0.85;
const NOTE_COLUMN_REM = 12;

const widthOf = (line, name) =>
  line.querySelector(`:scope > [data-cell="${name}"]`)?.offsetWidth ?? 0;

function useLadderFit(ref, count) {
  useLayoutEffect(() => {
    const list = ref.current;
    if (!list || typeof ResizeObserver === 'undefined') return;
    let width = -1;

    const read = () =>
      [...list.children]
        .map((li) => li.querySelector(':scope > [data-line]'))
        .filter(Boolean)
        .map((line) => {
          const whole = line.querySelector(':scope > [data-cell="whole"]');
          return whole
            ? { line, whole: whole.offsetWidth }
            : {
                line,
                lhs: widthOf(line, 'lhs'),
                rel: widthOf(line, 'rel'),
                rhs: widthOf(line, 'rhs'),
              };
        });
    const own = (row) => row.whole ?? row.lhs + row.rel + row.rhs;
    const needed = (rows) => {
      const aligned = rows.filter((row) => row.whole === undefined && !row.stacked);
      const columns = ['lhs', 'rel', 'rhs'].reduce(
        (sum, name) => sum + Math.max(0, ...aligned.map((row) => row[name])),
        0
      );
      const wholes = rows.filter((row) => row.whole !== undefined && !row.stacked).map(own);
      return Math.max(columns, ...wholes);
    };
    const reserved = () => {
      const tracks = getComputedStyle(list).gridTemplateColumns.trim().split(/\s+/).filter(Boolean);
      if (tracks.length < 4) return 0;
      return (
        NOTE_COLUMN_REM * parseFloat(getComputedStyle(document.documentElement).fontSize || 16)
      );
    };

    const fit = () => {
      list.style.removeProperty('--ladder-fit');
      const displays = [...list.querySelectorAll('.math-display')];
      for (const display of displays) {
        display.style.removeProperty('--fit');
        delete display.dataset.wrap;
      }
      for (const line of list.querySelectorAll(':scope > li > [data-line]'))
        delete line.dataset.stack;
      const room = list.clientWidth - reserved();
      const settle = () => {
        for (const display of displays) display.dispatchEvent(new Event('refit'));
      };
      let rows = read();
      let need = needed(rows);
      if (need <= room + 1) return settle();
      let scale = 1;
      for (let pass = 0; pass < 3 && need > room + 1 && scale > MIN_FIT; pass++) {
        scale = Math.max(MIN_FIT, (scale * room) / need);
        list.style.setProperty('--ladder-fit', scale.toFixed(3));
        rows = read();
        need = needed(rows);
      }
      while (need > room + 1) {
        const widest = rows.filter((row) => !row.stacked).sort((a, b) => own(b) - own(a))[0];
        if (!widest) break;
        widest.stacked = true;
        widest.line.dataset.stack = '';
        need = needed(rows);
      }
      settle();
    };

    const watch = new ResizeObserver(() => {
      if (list.clientWidth === width) return;
      width = list.clientWidth;
      fit();
    });
    watch.observe(list);
    document.fonts?.ready.then(fit);
    document.fonts?.addEventListener('loadingdone', fit);
    return () => {
      watch.disconnect();
      document.fonts?.removeEventListener('loadingdone', fit);
    };
  }, [ref, count]);
}

function Steps({ steps, dir, className = '', shown = undefined }) {
  const list = useRef(null);
  useLadderFit(list, steps.length);
  return (
    <ol
      ref={list}
      dir={dir}
      aria-live="polite"
      className={`grid grid-cols-[auto_auto_1fr] gap-y-3 @2xl:grid-cols-[auto_auto_auto_minmax(12rem,1fr)] ${className}`}
    >
      {steps.map((st, i) => (
        <Step key={i} step={st} dir={dir} className={stepCue(shown, i)} open={shown?.open[i]} />
      ))}
    </ol>
  );
}

export default function Worked({ worked, reveal = undefined, onStep = () => {} }) {
  const t = useT();
  const dir = useMathNotation() === 'ar' ? 'rtl' : 'ltr';
  const [shown, setShown] = useState(1);
  const total = worked.steps.length;
  const done = shown >= total;
  const driven = reveal === undefined ? undefined : workedShown(worked, reveal);
  const showUpTo = (n) => {
    setShown(n);
    onStep(n);
  };

  return (
    <figure className={cued('@container rounded-xl bg-neutral-50 px-5 py-[18px]', reveal)}>
      {worked.title && (
        <figcaption className="mb-4">
          <RichText className="font-semibold leading-7 text-neutral-900">{worked.title}</RichText>
        </figcaption>
      )}
      <div className="overflow-x-auto overflow-y-hidden">
        <Steps
          steps={driven ? worked.steps : worked.steps.slice(0, shown)}
          dir={dir}
          shown={driven}
        />
      </div>
      {!driven && !done && (
        <div className="mt-5 flex flex-wrap items-center gap-2">
          <Button size="sm" variant="secondary" onClick={() => showUpTo(shown + 1)}>
            {t('worked.next')}
          </Button>
          {total - shown > 1 && (
            <Button size="sm" variant="ghost" onClick={() => showUpTo(total)}>
              {t('worked.all')}
            </Button>
          )}
        </div>
      )}
      {(driven || done) && worked.text && (
        <RichText
          blocks
          className={`read mt-5 block text-neutral-900 ${driven ? appear(driven.closing) : 'animate-fade-in-up'}`}
        >
          {worked.text}
        </RichText>
      )}
    </figure>
  );
}
