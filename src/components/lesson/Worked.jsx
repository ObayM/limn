'use client';
import { useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { useMathNotation } from '@/engine/artex/context';
import { splitRelation } from '@/engine/worked';
import { useT } from '@/components/i18n/LocaleProvider';
import Button from '@/components/ui/Button';
import RichText from './RichText';

const math = (tex) => `$\\displaystyle ${tex}$`;
const cell = 'read-md block whitespace-nowrap text-neutral-900 @lg:read';

function Line({ tex, dir }) {
  const parts = splitRelation(tex);
  if (!parts)
    return (
      <div dir={dir} className="col-span-3">
        <RichText className={cell}>{math(tex)}</RichText>
      </div>
    );
  return (
    <div dir={dir} className="col-span-3 grid grid-cols-subgrid items-baseline">
      <div className="text-end">
        {parts.lhs && <RichText className={cell}>{math(parts.lhs)}</RichText>}
      </div>
      <div className="px-[0.3em] text-center">
        <RichText className={cell}>{math(parts.rel)}</RichText>
      </div>
      <div className="text-start">
        {parts.rhs && <RichText className={cell}>{math(parts.rhs)}</RichText>}
      </div>
    </div>
  );
}

function Step({ step, dir, fresh }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  return (
    <li
      className={`col-span-full grid grid-cols-subgrid items-baseline gap-y-1 ${fresh ? 'animate-fade-in-up' : ''}`}
    >
      <Line tex={step.tex} dir={dir} />
      {step.why && (
        <RichText className="read-sm col-span-full block text-neutral-500 @2xl:col-span-1 @2xl:ps-8">
          {step.why}
        </RichText>
      )}
      {step.detail && (
        <div className="col-span-full">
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
              className="mt-3 animate-fade-in-up border-s border-neutral-200 ps-4"
            />
          )}
        </div>
      )}
    </li>
  );
}

function Steps({ steps, dir, className = '' }) {
  return (
    <ol
      aria-live="polite"
      className={`grid grid-cols-[auto_auto_minmax(0,1fr)] gap-y-3 @2xl:grid-cols-[auto_auto_auto_minmax(0,1fr)] ${className}`}
    >
      {steps.map((st, i) => (
        <Step key={i} step={st} dir={dir} fresh={i > 0} />
      ))}
    </ol>
  );
}

export default function Worked({ worked }) {
  const t = useT();
  const dir = useMathNotation() === 'ar' ? 'rtl' : 'ltr';
  const [shown, setShown] = useState(1);
  const total = worked.steps.length;
  const done = shown >= total;

  return (
    <figure className="@container rounded-xl bg-neutral-50 px-5 py-[18px]">
      {worked.title && (
        <figcaption className="mb-4">
          <RichText className="font-semibold leading-7 text-neutral-900">{worked.title}</RichText>
        </figcaption>
      )}
      <div className="overflow-x-auto overflow-y-hidden">
        <Steps steps={worked.steps.slice(0, shown)} dir={dir} />
      </div>
      {!done && (
        <div className="mt-5 flex flex-wrap items-center gap-2">
          <Button size="sm" variant="secondary" onClick={() => setShown((n) => n + 1)}>
            {t('worked.next')}
          </Button>
          {total - shown > 1 && (
            <Button size="sm" variant="ghost" onClick={() => setShown(total)}>
              {t('worked.all')}
            </Button>
          )}
        </div>
      )}
      {done && worked.text && (
        <RichText blocks className="read mt-5 block animate-fade-in-up text-neutral-900">
          {worked.text}
        </RichText>
      )}
    </figure>
  );
}
