'use client';
import { useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { useMathNotation } from '@/engine/artex/context';
import { splitRelation } from '@/engine/worked';
import { workedShown } from '@/engine/runtime/beats';
import { useLocale, useT } from '@/components/i18n/LocaleProvider';
import { isRtl } from '@/lib/locale';
import Button from '@/components/ui/Button';
import RichText from './RichText';
import { appear, cued } from './reveal';

const math = (tex) => `$\\displaystyle ${tex}$`;
const cell = 'read-md block whitespace-nowrap text-neutral-900 @lg:read';

function Line({ tex, dir }) {
  const parts = splitRelation(tex);
  if (!parts)
    return (
      <div dir={dir} className="scroll-quiet col-span-3">
        <RichText className={cell}>{math(tex)}</RichText>
      </div>
    );
  return (
    <div dir={dir} className="col-span-3 grid grid-cols-subgrid items-baseline">
      <div className="scroll-quiet text-end">
        {parts.lhs && <RichText className={cell}>{math(parts.lhs)}</RichText>}
      </div>
      <div className="scroll-quiet px-[0.3em] text-center">
        <RichText className={cell}>{math(parts.rel)}</RichText>
      </div>
      <div className="scroll-quiet text-start">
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
          className="read-sm col-span-full block text-neutral-500 @2xl:col-span-1 @2xl:ps-8"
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

function Steps({ steps, dir, className = '', shown = undefined }) {
  return (
    <ol
      dir={dir}
      aria-live="polite"
      className={`grid grid-cols-[auto_auto_minmax(0,1fr)] gap-y-3 @2xl:grid-cols-[auto_auto_auto_minmax(12rem,1fr)] ${className}`}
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
