'use client';
import { useId, useState } from 'react';
import { BookOpen, ChevronDown, CircleHelp, Info, Lightbulb, TriangleAlert } from 'lucide-react';
import RichText from './RichText';
import { useT } from '@/components/i18n/LocaleProvider';

const TONES = {
  definition: { Icon: BookOpen, box: 'border-primary-100 bg-primary-50', icon: 'text-primary-500' },
  trap: { Icon: TriangleAlert, box: 'border-danger-100 bg-danger-50', icon: 'text-danger-500' },
  tip: { Icon: Lightbulb, box: 'border-warning-100 bg-warning-50', icon: 'text-warning-500' },
  note: { Icon: Info, box: 'border-neutral-200 bg-neutral-50', icon: 'text-neutral-500' },
  more: { Icon: CircleHelp, box: 'border-neutral-200 bg-card', icon: 'text-primary-500' },
};

export default function Callout({ block }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const panelId = useId();
  const { Icon, box, icon } = TONES[block.tone] ?? TONES.note;
  const title = block.title ?? t(`callout.${block.tone}`);
  const source = block.source && <span className="text-sm text-neutral-500">{block.source}</span>;

  if (block.tone === 'more') {
    return (
      <div className={`max-w-[42rem] rounded-2xl border ${box}`}>
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          aria-expanded={open}
          aria-controls={panelId}
          className="tap-target-h flex w-full items-center gap-3 px-5 py-3 text-start font-semibold text-neutral-700"
        >
          <Icon className={`h-5 w-5 shrink-0 ${icon}`} />
          <RichText className="flex-1">{title}</RichText>
          <ChevronDown
            className={`h-5 w-5 shrink-0 text-neutral-400 transition-transform ${open ? 'rotate-180' : ''}`}
          />
        </button>
        {open && (
          <div id={panelId} className="animate-fade-in-up flex flex-col gap-1 px-5 pb-4">
            <RichText blocks className="block text-lg leading-[1.7] text-neutral-700">
              {block.text}
            </RichText>
            {source}
          </div>
        )}
      </div>
    );
  }

  return (
    <div className={`flex max-w-[42rem] items-start gap-3 rounded-2xl border px-5 py-4 ${box}`}>
      <Icon className={`mt-1 h-5 w-5 shrink-0 ${icon}`} />
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <RichText className="font-bold text-neutral-800">{title}</RichText>
        <RichText blocks className="block text-lg leading-[1.7] text-neutral-700">
          {block.text}
        </RichText>
        {source}
      </div>
    </div>
  );
}
