'use client';
import { Sigma } from 'lucide-react';
import RichText from './RichText';
import { cued } from './reveal';

export default function Law({ law, reveal = undefined }) {
  return (
    <figure
      className={cued(
        'grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1.5 rounded-xl bg-neutral-50 px-5 py-[18px]',
        reveal
      )}
    >
      <Sigma className="mt-1 h-5 w-5 text-primary-500" aria-hidden="true" />
      <figcaption className="min-w-0">
        <RichText className="scroll-quiet block font-semibold leading-7 text-neutral-900">
          {law.name}
        </RichText>
      </figcaption>
      <RichText blocks className="read scroll-quiet col-span-full block text-neutral-900">
        {`$$${law.tex}$$`}
      </RichText>
      {law.units && (
        <RichText className="read-sm scroll-quiet col-span-full block text-center text-neutral-500">
          {law.units}
        </RichText>
      )}
      {law.text && (
        <RichText
          blocks
          className="read scroll-quiet col-span-full block text-neutral-900 md:col-start-2"
        >
          {law.text}
        </RichText>
      )}
    </figure>
  );
}
