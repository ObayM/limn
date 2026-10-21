import { hashSeed, mulberry32 } from '@/lib/warmup/rng';

export interface GasSpec {
  count: number;
  length: number;
  width: number;
  speed: number;
  meanFree: number;
  seed: string;
  pairs?: { about: number; delay: [number, number] };
}

export interface GasTime {
  tau: number;
  shift: number;
}

export interface Gas {
  spec: GasSpec;
  along(i: number, tau: number): number;
  across(i: number, tau: number): number;
}

interface Track {
  t: number[];
  s: number[];
  u: number[];
  vs: number[];
  vu: number[];
}

const START = -1;
const AHEAD = 30;

const track = (): Track => ({ t: [], s: [], u: [], vs: [], vu: [] });

function push(tr: Track, t: number, s: number, u: number, vs: number, vu: number) {
  tr.t.push(t);
  tr.s.push(s);
  tr.u.push(u);
  tr.vs.push(vs);
  tr.vu.push(vu);
}

function segment(tr: Track, tau: number): number {
  let lo = 0;
  let hi = tr.t.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (tr.t[mid] <= tau) lo = mid;
    else hi = mid - 1;
  }
  return lo;
}

export function fold(u: number, width: number): number {
  const period = 2 * width;
  const m = ((u % period) + period) % period;
  return m <= width ? m : period - m;
}

export const wrap = (s: number, length: number) => ((s % length) + length) % length;

function walker(spec: GasSpec, index: number, walkers: number) {
  const rng = mulberry32(hashSeed(spec.seed, index));
  const pairs = spec.pairs;
  const lead = track();
  const mate = pairs ? track() : null;
  const delay = pairs ? pairs.delay[0] + (pairs.delay[1] - pairs.delay[0]) * rng() : 0;
  let s = ((index + rng()) * spec.length) / walkers;
  let u = rng() * spec.width;
  let mu = rng() * spec.width;
  let end = START - delay;

  const extend = (until: number) => {
    while (end <= until) {
      const theta = 2 * Math.PI * rng();
      const vs = spec.speed * Math.cos(theta);
      const vu = spec.speed * Math.sin(theta);
      const dt = -spec.meanFree * Math.log(1 - rng());
      push(lead, end, s, u, vs, vu);
      if (mate && pairs) {
        const mvu = (rng() < 0.5 ? -1 : 1) * Math.abs(vu);
        push(mate, end + delay, 2 * pairs.about - s, mu, -vs, mvu);
        mu += mvu * dt;
      }
      s += vs * dt;
      u += vu * dt;
      end += dt;
    }
  };

  return { lead, mate, delay, extend, reach: () => end };
}

export function makeGas(spec: GasSpec): Gas {
  const paired = Boolean(spec.pairs);
  const n = paired ? Math.ceil(spec.count / 2) : spec.count;
  const walkers = Array.from({ length: n }, (_, k) => walker(spec, k, n));

  const trackOf = (i: number, tau: number) => {
    const w = walkers[paired ? i >> 1 : i];
    if (w.reach() <= tau + w.delay) w.extend(tau + w.delay + AHEAD);
    return paired && i % 2 === 1 ? w.mate! : w.lead;
  };

  return {
    spec,
    along(i, tau) {
      const tr = trackOf(i, tau);
      const k = segment(tr, tau);
      return tr.s[k] + tr.vs[k] * (tau - tr.t[k]);
    },
    across(i, tau) {
      const tr = trackOf(i, tau);
      const k = segment(tr, tau);
      return fold(tr.u[k] + tr.vu[k] * (tau - tr.t[k]), spec.width);
    },
  };
}

export function crossings(gas: Gas, cut: number, from: GasTime, to: GasTime): number {
  const { count, length } = gas.spec;
  let net = 0;
  for (let i = 0; i < count; i++) {
    const a = gas.along(i, from.tau) + from.shift;
    const b = gas.along(i, to.tau) + to.shift;
    net += Math.floor((b - cut) / length) - Math.floor((a - cut) / length);
  }
  return net;
}

export function smoothstepIntegral(t: number, ramp: number): number {
  if (t <= 0) return 0;
  if (t >= ramp) return ramp / 2 + (t - ramp);
  const u = t / ramp;
  return ramp * (u * u * u - (u * u * u * u) / 2);
}

export const DRIFT_RAMP = 1.5;

export function gasTime(
  t: number,
  runFrom: number | undefined,
  driftFrom: number | undefined,
  drift: number
): GasTime {
  return {
    tau: runFrom === undefined ? 0 : Math.max(0, t - runFrom),
    shift: driftFrom === undefined ? 0 : drift * smoothstepIntegral(t - driftFrom, DRIFT_RAMP),
  };
}
