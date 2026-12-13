// ---------- dsp/beats/tempo: a beat's period, read from how an onset envelope repeats ----------
// An envelope lines up with itself shifted by a beat: its autocorrelation peaks there.
// Peaks at half and double the beat compete; a prior on the tempo picks between them.
import type { OnsetEnvelope } from '../onsets/index.ts';

export type TempoOptions = {
  // the slowest and the fastest tempo searched, in beats a minute
  readonly minBpm?: number;
  readonly maxBpm?: number;
  // the tempo the prior favors most, and its spread in octaves
  readonly priorBpm?: number;
  readonly priorOctaves?: number;
};

const MIN_BPM = 60;
const MAX_BPM = 180;
// most dance music sits near here: a tempo an octave off counts about 0.6 as much
const PRIOR_BPM = 110;
const PRIOR_OCTAVES = 1;

// the tempo in beats a minute; NaN where the envelope repeats at no tempo in the range
export function tempoOf(envelope: OnsetEnvelope, options: TempoOptions = {}): number {
  const period = periodOf(envelope, options);
  if (period === undefined) {
    return Number.NaN;
  }
  return 60 / (period * envelope.hopSeconds);
}

// the beat's period in frames, the best peak weighted by the prior; none without a peak
export function periodOf(envelope: OnsetEnvelope, options: TempoOptions = {}): number | undefined {
  const { values, hopSeconds } = envelope;
  const lags = [lagOf(options.maxBpm ?? MAX_BPM, hopSeconds), lagOf(options.minBpm ?? MIN_BPM, hopSeconds)] as const;
  const prior = options.priorBpm ?? PRIOR_BPM;
  const octaves = options.priorOctaves ?? PRIOR_OCTAVES;
  function weight(lag: number): number {
    const bpm = 60 / (lag * hopSeconds);
    return Math.exp(-0.5 * (Math.log2(bpm / prior) / octaves) ** 2);
  }
  return bestPeak(autocorrelation(values, 0, values.length, lags), lags, weight);
}

function lagOf(bpm: number, hopSeconds: number): number {
  return Math.round(60 / bpm / hopSeconds);
}

// the mean product of the values from `from` to `to` with themselves `lag` frames later
export function autocorrelation(
  values: Float64Array,
  from: number,
  to: number,
  lags: readonly [number, number],
): Float64Array {
  const products = new Float64Array(lags[1] + 1);
  for (let lag = lags[0]; lag <= lags[1]; lag++) {
    let sum = 0;
    for (let i = from + lag; i < to; i++) {
      sum += values[i]! * values[i - lag]!;
    }
    products[lag] = sum / Math.max(1, to - from - lag);
  }
  return products;
}

// the lag of the highest local maximum, by its weight; the range's edges never count
export function bestPeak(
  products: Float64Array,
  lags: readonly [number, number],
  weight: (lag: number) => number,
): number | undefined {
  let best: number | undefined;
  let bestScore = 0;
  for (let lag = lags[0] + 1; lag < lags[1]; lag++) {
    const isPeak = products[lag]! > products[lag - 1]! && products[lag]! >= products[lag + 1]!;
    const score = products[lag]! * weight(lag);
    if (isPeak && score > bestScore) {
      best = lag;
      bestScore = score;
    }
  }
  return best;
}
