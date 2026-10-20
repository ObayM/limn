import {
  sceneViews,
  type BlockIR,
  type ExerciseIR,
  type SlideIR,
  type WorkedIR,
} from '@/engine/ir/lesson';
import { LIVE_SPAN } from '@/engine/live';
import { proseBlocks, type ProseBlock } from '@/engine/prose';

export type BeatKind =
  | 'paragraph'
  | 'math'
  | 'item'
  | 'row'
  | 'callout'
  | 'law'
  | 'step'
  | 'detail'
  | 'closing'
  | 'scene'
  | 'timeline'
  | 'goals'
  | 'exercise';

export type Beat = {
  kind: BeatKind;
  block: number;
  at: number;
  text: string;
  step?: number;
  narrate?: string;
  hint?: string;
};

export type Reveal = {
  blocks: number[];
  goals: number;
  exercise: number;
};

export type WorkedShown = {
  steps: number;
  open: boolean[];
  closing: boolean;
};

type Part = Omit<Beat, 'block' | 'at'>;

type SlideBeats = Pick<SlideIR, 'body' | 'scene' | 'pane' | 'scenes' | 'goals' | 'exercise'>;

const MASK = /\u0001(\d+)\u0001/g;

export const NO_BEAT: number | undefined = undefined;

export function bodyOf(slide: Pick<SlideIR, 'body' | 'scene'>): BlockIR[] {
  const blocks = slide.body ?? [];
  return slide.scene && !blocks.some((b) => b.kind === 'scene')
    ? [...blocks, { kind: 'scene' }]
    : blocks;
}

function proseParts(block: ProseBlock): Part[] {
  if (block.kind === 'p') return [{ kind: 'paragraph', text: block.text }];
  if (block.kind === 'math') return [{ kind: 'math', text: block.tex }];
  if (block.kind === 'list') return block.items.map((text) => ({ kind: 'item', text }));
  const rows = block.rows.length ? block.rows : [block.head ?? []];
  return rows.map((row) => ({ kind: 'row', text: row.join(' | ') }));
}

export function proseShown(blocks: ProseBlock[], count: number): number[] {
  let left = count;
  return blocks.map((block) => {
    const shown = Math.min(left, proseParts(block).length);
    left -= shown;
    return shown;
  });
}

function proseText(text: string): Part[] {
  const spans: string[] = [];
  const masked = text.replace(LIVE_SPAN, (span) => `\u0001${spans.push(span) - 1}\u0001`);
  return proseBlocks(masked)
    .flatMap(proseParts)
    .map((part) => ({
      ...part,
      text: part.text.replace(MASK, (_, i: string) => spans[Number(i)]),
    }));
}

function workedParts(worked: WorkedIR): Part[] {
  const steps = worked.steps.flatMap((st, step): Part[] => [
    { kind: 'step', text: st.tex, step },
    ...(st.detail
      ? [{ kind: 'detail' as const, text: st.detail.map((d) => d.tex).join('; '), step }]
      : []),
  ]);
  return worked.text ? [...steps, { kind: 'closing', text: worked.text }] : steps;
}

export function workedShown(worked: WorkedIR, count: number): WorkedShown {
  const shown = workedParts(worked).slice(0, count);
  return {
    steps: shown.filter((p) => p.kind === 'step').length,
    open: worked.steps.map((_, i) => shown.some((p) => p.kind === 'detail' && p.step === i)),
    closing: shown.some((p) => p.kind === 'closing'),
  };
}

function sceneParts(slide: SlideBeats, index: number | undefined): Part[] {
  const view = sceneViews(slide)[(index ?? -1) + 1];
  if (!view) return [];
  const steps = view.ir.timeline ?? [];
  const note = (i: number) => ({
    ...(steps[i].narrate !== undefined && { narrate: steps[i].narrate }),
    ...(steps[i].hint !== undefined && { hint: steps[i].hint }),
  });
  const first: Part = steps.length
    ? { kind: 'scene', text: steps[0].narrate ?? steps[0].label ?? 'scene', step: 0, ...note(0) }
    : { kind: 'scene', text: 'scene' };
  return [
    first,
    ...steps.slice(1).map(
      (st, k): Part => ({
        kind: 'timeline',
        text: st.narrate ?? st.label ?? `step ${k + 2}`,
        step: k + 1,
        ...note(k + 1),
      })
    ),
  ];
}

function blockParts(slide: SlideBeats, block: BlockIR): Part[] {
  if (block.kind === 'prose') return proseText(block.text);
  if (block.kind === 'callout')
    return [{ kind: 'callout', text: block.title ? `${block.title}: ${block.text}` : block.text }];
  if (block.kind === 'law') return [{ kind: 'law', text: `${block.name}: ${block.tex}` }];
  if (block.kind === 'worked') return workedParts(block);
  return sceneParts(slide, block.index);
}

function exerciseParts(exercise: ExerciseIR): Part[] {
  return [{ kind: 'exercise', text: exercise.prompt }];
}

const placed = (block: number, parts: Part[]): Beat[] =>
  parts.map((part, at) => ({ ...part, block, at }));

export function beatsOf(slide: SlideBeats): Beat[] {
  return [
    ...bodyOf(slide).flatMap((block, i) => placed(i, blockParts(slide, block))),
    ...(slide.goals?.length
      ? placed(-1, [{ kind: 'goals', text: slide.goals.map((g) => g.prompt).join('; ') }])
      : []),
    ...(slide.exercise ? placed(-1, exerciseParts(slide.exercise)) : []),
  ];
}

export function revealOf(beats: Beat[], count: number): Reveal {
  const shown = beats.slice(0, Math.max(0, count));
  const size = beats.reduce((n, b) => Math.max(n, b.block + 1), 0);
  const reveal: Reveal = { blocks: Array<number>(size).fill(0), goals: 0, exercise: 0 };
  for (const b of shown) {
    if (b.kind === 'goals') reveal.goals += 1;
    else if (b.kind === 'exercise') reveal.exercise += 1;
    else reveal.blocks[b.block] += 1;
  }
  return reveal;
}
