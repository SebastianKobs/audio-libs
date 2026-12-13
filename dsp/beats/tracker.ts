// ---------- dsp/beats/tracker: beats that follow a played tempo, by dynamic programming ----------
// Each frame's score: its onset strength, plus the best earlier beat's score, less a penalty
// for a gap that differs from the local period (Ellis 2007). The best chain is the beats.
// The local period comes from short windows, so a band that speeds up is followed.
import type { OnsetEnvelope } from '../onsets/index.ts';
import { autocorrelation, bestPeak, periodOf, type TempoOptions } from './tempo.ts';

export type BeatOptions = TempoOptions & {
  // how hard a gap off the local period is punished: higher holds the tempo steadier
  readonly tightness?: number;
  // the window the local period is read in, in seconds
  readonly windowSeconds?: number;
  // how far the local period may stray from the whole envelope's, as a share
  readonly spread?: number;
};

// tried on a played jazz-funk track: 100 let syncopated hits pull the beats off
const TIGHTNESS = 400;
const WINDOW_SECONDS = 6;
const SPREAD = 0.15;
// the gaps searched, in local periods: wider only adds fills and breaks as beats
const SHORTEST_GAP = 0.7;
const LONGEST_GAP = 1.4;
// the windows a local period is the median of: one fill moves one window, the median drops it
const MEDIAN_WINDOWS = 5;
// a played beat lands up to about 15 ms off: a window holds few beats, so its autocorrelation
// is a comb of narrow spikes; it is blurred over this share of the period first
const BLUR = 0.03;
// a window's own peak must beat its product at the whole's period by this much: where nothing
// pulses clearly, as in a free ending, near-equal peaks would make the tempo jump
const CLEAR_PEAK = 1.2;
// a beat at either end weaker than this share of the beats' rms is silence, not a beat
const TRIM_SHARE = 0.5;

// the beats' times in seconds; none where the envelope holds no onset or no tempo
export function trackBeats(envelope: OnsetEnvelope, options: BeatOptions = {}): number[] {
  const period = periodOf(envelope, options);
  if (period === undefined || !envelope.values.some((value) => value > 0)) {
    return [];
  }
  const periodAt = localPeriods(envelope, period, options);
  const frames = trimmed(chainOf(envelope.values, periodAt, period, options.tightness ?? TIGHTNESS), envelope.values);
  return frames.map((frame) => envelope.startSeconds + frame * envelope.hopSeconds);
}

// the period at any frame: each window's best peak near the whole's, a median, read between windows
function localPeriods(envelope: OnsetEnvelope, period: number, options: BeatOptions): (frame: number) => number {
  const { values, hopSeconds } = envelope;
  // whole frames: a fraction as an index reads undefined, and every product NaN
  const step = Math.round((options.windowSeconds ?? WINDOW_SECONDS) / hopSeconds / 2);
  const spread = options.spread ?? SPREAD;
  const near = [Math.round(period * (1 - spread)), Math.round(period * (1 + spread))] as const;
  const blur = Math.max(1, Math.round(period * BLUR));
  const wide = [near[0] - blur, near[1] + blur] as const;
  const windows: number[] = [];
  for (let center = 0; center < values.length; center += step) {
    const from = Math.max(0, center - step);
    const to = Math.min(values.length, center + step);
    windows.push(
      to - from > 2 * wide[1] ? clearPeak(blurred(autocorrelation(values, from, to, wide), near, blur)) : period,
    );
  }
  // the window's own peak, where it stands clearly over its product at the whole's period
  function clearPeak(products: Float64Array): number {
    const local = bestPeak(products, near, () => 1);
    if (local === undefined || products[local]! < CLEAR_PEAK * products[period]!) {
      return period;
    }
    return local;
  }
  const medians = windows.map((_, i) => medianOf(windows.slice(Math.max(0, i - 2), i + MEDIAN_WINDOWS - 2)));
  return (frame) => {
    const place = Math.min(medians.length - 1, frame / step);
    const before = Math.floor(place);
    const after = Math.min(medians.length - 1, before + 1);
    return medians[before]! + (medians[after]! - medians[before]!) * (place - before);
  };
}

// each lag in `lags` the mean of the products within `reach` lags of it
function blurred(products: Float64Array, lags: readonly [number, number], reach: number): Float64Array {
  const means = new Float64Array(products.length);
  for (let lag = lags[0]; lag <= lags[1]; lag++) {
    let sum = 0;
    for (let other = lag - reach; other <= lag + reach; other++) {
      sum += products[other]!;
    }
    means[lag] = sum / (2 * reach + 1);
  }
  return means;
}

function medianOf(values: readonly number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)]!;
}

// the best chain of beats, its frames in order
function chainOf(
  values: Float64Array,
  periodAt: (frame: number) => number,
  period: number,
  tightness: number,
): number[] {
  const score = new Float64Array(values.length);
  const previous = new Int32Array(values.length).fill(-1);
  for (let t = 0; t < values.length; t++) {
    const local = periodAt(t);
    let best = 0;
    const earliest = Math.max(0, Math.round(t - LONGEST_GAP * local));
    for (let before = earliest; before <= t - Math.round(SHORTEST_GAP * local); before++) {
      const candidate = score[before]! - tightness * Math.log((t - before) / local) ** 2;
      if (candidate > best) {
        best = candidate;
        previous[t] = before;
      }
    }
    score[t] = values[t]! + best;
  }
  let last = values.length - 1;
  for (let t = Math.max(0, values.length - Math.round(period)); t < values.length; t++) {
    if (score[t]! > score[last]!) {
      last = t;
    }
  }
  const chain: number[] = [];
  for (let t = last; t >= 0; t = previous[t]!) {
    chain.push(t);
  }
  return chain.reverse();
}

// the chain runs on through silence at either end with no penalty: those beats are dropped
function trimmed(frames: number[], values: Float64Array): number[] {
  const rms = Math.sqrt(frames.reduce((sum, frame) => sum + values[frame]! ** 2, 0) / frames.length);
  const isHeard = (frame: number): boolean => values[frame]! >= TRIM_SHARE * rms;
  const first = frames.findIndex(isHeard);
  const last = frames.findLastIndex(isHeard);
  return frames.slice(first, last + 1);
}
