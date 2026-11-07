'use client';
import { useId, useState } from 'react';
import { BookOpen, ChevronDown, CircleHelp, Info, Lightbulb, TriangleAlert } from 'lucide-react';
import RichText from './RichText';
import { cued } from './reveal';
import { useT } from '@/components/i18n/LocaleProvider';

const TONES = {
  definition: { Icon: BookOpen, box: 'bg-primary-50', icon: 'text-primary-500' },
  trap: { Icon: TriangleAlert, box: 'bg-danger-50', icon: 'text-danger-600' },
  tip: { Icon: Lightbulb, box: 'bg-warning-50', icon: 'text-warning-700' },
  note: { Icon: Info, box: 'bg-neutral-50', icon: 'text-neutral-500' },
  more: { Icon: CircleHelp, box: 'bg-neutral-50', icon: 'text-primary-500' },
};

export default function Callout({ block, reveal = undefined }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const panelId = useId();
  const { Icon, box, icon } = TONES[block.tone] ?? TONES.note;
  const title = block.title ?? t(`callout.${block.tone}`);
  const text = (
    <RichText
      blocks
      className="read scroll-quiet col-span-full block text-neutral-900 md:col-start-2"
    >
      {block.text}
    </RichText>
  );
  const source = block.source && (
    <span className="read-sm col-span-full text-neutral-500 md:col-start-2">{block.source}</span>
  );

  if (block.tone === 'more') {
    return (
      <div className={cued(`rounded-xl ${box}`, reveal)}>
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          aria-expanded={open}
          aria-controls={panelId}
          className="flex min-h-14 w-full items-center gap-3 rounded-xl px-5 text-start font-medium text-neutral-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-500"
        >
          <Icon className={`h-5 w-5 shrink-0 ${icon}`} aria-hidden="true" />
          <RichText className="scroll-quiet block flex-1">{title}</RichText>
          <ChevronDown
            className={`h-5 w-5 shrink-0 text-neutral-500 transition-transform ${open ? 'rotate-180' : ''}`}
            aria-hidden="true"
          />
        </button>
        {open && (
          <div id={panelId} className="flex flex-col gap-1.5 px-5 pb-[18px]">
            {text}
            {source}
          </div>
        )}
      </div>
    );
  }

  return (
    <aside
      className={cued(
        `grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1.5 rounded-xl px-5 py-[18px] ${box}`,
        reveal
      )}
    >
      <Icon className={`mt-1 h-5 w-5 ${icon}`} aria-hidden="true" />
      <RichText className="scroll-quiet block font-semibold leading-7 text-neutral-900">
        {title}
      </RichText>
      {text}
      {source}
    </aside>
  );
}
