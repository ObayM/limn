export interface StudioState {
  slide: number;
  beat: number;
}

export function initialStudio(slide = 0): StudioState {
  return { slide, beat: 0 };
}

export function clamp(counts: number[], state: StudioState): StudioState {
  if (!counts.length) return initialStudio();
  const slide = Math.max(0, Math.min(counts.length - 1, Math.floor(state.slide)));
  const beat = Math.max(0, Math.min(counts[slide], Math.floor(state.beat)));
  return slide === state.slide && beat === state.beat ? state : { slide, beat };
}

export function next(counts: number[], state: StudioState): StudioState {
  const here = clamp(counts, state);
  if (here.beat < (counts[here.slide] ?? 0)) return { slide: here.slide, beat: here.beat + 1 };
  return nextSlide(counts, here);
}

export function back(counts: number[], state: StudioState): StudioState {
  const here = clamp(counts, state);
  if (here.beat > 0) return { slide: here.slide, beat: here.beat - 1 };
  if (here.slide > 0) return { slide: here.slide - 1, beat: counts[here.slide - 1] };
  return here;
}

export function showRest(counts: number[], state: StudioState): StudioState {
  const here = clamp(counts, state);
  return { slide: here.slide, beat: counts[here.slide] ?? 0 };
}

export function nextSlide(counts: number[], state: StudioState): StudioState {
  const here = clamp(counts, state);
  return here.slide < counts.length - 1 ? initialStudio(here.slide + 1) : here;
}

export function prevSlide(counts: number[], state: StudioState): StudioState {
  const here = clamp(counts, state);
  return here.slide > 0 ? initialStudio(here.slide - 1) : here;
}

export function first(): StudioState {
  return initialStudio();
}

export function jumpTo(counts: number[], slide: number): StudioState {
  return clamp(counts, initialStudio(slide));
}
