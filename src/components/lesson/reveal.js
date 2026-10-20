export const appear = (on) => (on ? 'animate-reveal' : 'invisible');

export const cue = (count, at = 0) => (count === undefined ? undefined : appear(count > at));

export const cued = (base, count, at = 0) =>
  count === undefined ? base : `${base} ${appear(count > at)}`;
