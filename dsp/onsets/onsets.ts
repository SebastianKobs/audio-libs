// ---------- dsp/onsets/onsets: how strongly each band's spectrum rises, hop by hop ----------
// A note's attack lights many bins at once: the spectral flux sums each bin's rise in level.
// One FFT a hop serves every band; each band's curve is cleaned and scaled the same way.
import { fft } from '../measures/index.ts';

// a band in Hz, its low edge and its high edge
export type Band = readonly [low: number, high: number];
// one value a hop; frame i stands at startSeconds + i × hopSeconds, its window's center
export type OnsetEnvelope = {
  readonly values: Float64Array;
  readonly hopSeconds: number;
  readonly startSeconds: number;
};
export type OnsetOptions = {
  // the FFT's window in samples, a power of two
  readonly size?: number;
  // the samples from one frame to the next
  readonly hop?: number;
  // the frames a rise is measured over: a slow attack still counts
  readonly lag?: number;
  // the frames each side the local mean is taken over, the floor the curve stands on
  readonly reach?: number;
  // called with the share of the spectra taken, from 0 to 1: they take most of the time
  readonly onProgress?: (share: number) => void;
};

const SIZE = 1024;
const HOP = 128;
const LAG = 4;
// about 0.58 s each side at 44.1 kHz: longer than a beat, shorter than a phrase
const REACH = 200;
// a bin's level: log(1 + GAIN × magnitude), so quiet bins count and loud ones don't swamp
const GAIN = 1000;
// the frames from one progress report to the next: about 1.5 s of sound at 44.1 kHz, some 30 ms of work
const REPORT_EVERY = 512;

// each band's onset envelope, in the order of `bands`
export function bandOnsets(
  samples: Float32Array,
  sampleRate: number,
  bands: readonly Band[],
  options: OnsetOptions = {},
): OnsetEnvelope[] {
  const size = options.size ?? SIZE;
  const hop = options.hop ?? HOP;
  const lag = options.lag ?? LAG;
  const reach = options.reach ?? REACH;
  const levels = levelsOf(samples, size, hop, options.onProgress);
  const shape = { hopSeconds: hop / sampleRate, startSeconds: size / 2 / sampleRate };
  return bands.map((band) => {
    const low = Math.ceil((band[0] * size) / sampleRate);
    const high = Math.min(size / 2, Math.floor((band[1] * size) / sampleRate));
    const flux = fluxOf(levels, low, high, lag);
    return { ...shape, values: atUnitSpread(aboveLocalMean(flux, reach)) };
  });
}

// each frame's log level per bin up to Nyquist, under a Hann window
function levelsOf(
  samples: Float32Array,
  size: number,
  hop: number,
  onProgress?: (share: number) => void,
): Float64Array[] {
  const frames = Math.max(0, Math.floor((samples.length - size) / hop));
  const window = Float64Array.from({ length: size }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / size));
  const real = new Float64Array(size);
  const imaginary = new Float64Array(size);
  const levels: Float64Array[] = [];
  for (let frame = 0; frame < frames; frame++) {
    if (frame % REPORT_EVERY === 0) {
      onProgress?.(frame / frames);
    }
    for (let i = 0; i < size; i++) {
      real[i] = samples[frame * hop + i]! * window[i]!;
      imaginary[i] = 0;
    }
    fft(real, imaginary);
    const level = new Float64Array(size / 2 + 1);
    for (let bin = 0; bin <= size / 2; bin++) {
      level[bin] = Math.log(1 + (GAIN * Math.hypot(real[bin]!, imaginary[bin]!)) / size);
    }
    levels.push(level);
  }
  onProgress?.(1);
  return levels;
}

// the sum of each bin's rise since `lag` frames before, falls not counted
function fluxOf(levels: readonly Float64Array[], low: number, high: number, lag: number): Float64Array {
  const flux = new Float64Array(levels.length);
  for (let frame = lag; frame < levels.length; frame++) {
    const now = levels[frame]!;
    const before = levels[frame - lag]!;
    let sum = 0;
    for (let bin = low; bin <= high; bin++) {
      sum += Math.max(0, now[bin]! - before[bin]!);
    }
    flux[frame] = sum;
  }
  return flux;
}

// a steady sound keeps some flux: its local mean is taken out, and what falls below cut to 0
function aboveLocalMean(values: Float64Array, reach: number): Float64Array {
  const prefix = new Float64Array(values.length + 1);
  for (let i = 0; i < values.length; i++) {
    prefix[i + 1] = prefix[i]! + values[i]!;
  }
  return values.map((value, i) => {
    const from = Math.max(0, i - reach);
    const to = Math.min(values.length, i + reach + 1);
    return Math.max(0, value - (prefix[to]! - prefix[from]!) / (to - from));
  });
}

// scaled to an rms of 1; all zeros stay zeros
function atUnitSpread(values: Float64Array): Float64Array {
  let squares = 0;
  for (const value of values) {
    squares += value * value;
  }
  const rms = Math.sqrt(squares / values.length);
  if (!(rms > 0)) {
    return values;
  }
  return values.map((value) => value / rms);
}

// envelopes of one signal summed and scaled to an rms of 1 again, so a sum weighs as one band
export function sumOf(envelopes: readonly OnsetEnvelope[]): OnsetEnvelope {
  const [first] = envelopes;
  if (!first) {
    return { values: new Float64Array(0), hopSeconds: 0, startSeconds: 0 };
  }
  const sum = new Float64Array(first.values.length);
  for (const envelope of envelopes) {
    envelope.values.forEach((value, i) => (sum[i] = sum[i]! + value));
  }
  return { hopSeconds: first.hopSeconds, startSeconds: first.startSeconds, values: atUnitSpread(sum) };
}
