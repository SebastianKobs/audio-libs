// ---------- dsp/onsets/vinyl: a record's rumble and clicks, taken out before onsets are read ----------
// Rumble sits under the lowest band but leaks into it through the FFT's window.
// A click lights every bin at once, as a hit does: unbridged, each one reads as an onset.
// Both are made for reading onsets, not for listening: a click is bridged by a straight line.
import { biquadOf, runBiquad } from '../filters/index.ts';

// under the lowest band (40 Hz): a turntable's rumble and a warped record's swell sit below it
const RUMBLE_HZ = 30;
// clicks are found above this, where music holds little but cymbals and a click holds much
const CLICK_HZ = 6000;
// the detector's level: the median of blocks around, so one click does not raise its own threshold
const BLOCK = 256;
const BLOCKS_AROUND = 4;
// a sample this many times the level around is part of a click
const OVER_LEVEL = 8;
// the level's floor, -60 dBFS: music with nothing up there would make any edge a click
const FLOOR = 0.001;
// flagged samples closer than this join one run; a run longer than LONGEST is a sound, kept
const JOIN_SECONDS = 0.001;
const LONGEST_SECONDS = 0.002;
// a hit's decay crosses the threshold again a few ms after it: a short run this soon after a
// sound is part of it, not a click. Longer joins would make two close clicks one sound
const AFTER_SOUND_SECONDS = 0.01;
// the bridge reaches this far past a run: the detector's filters smear a click's edges
const MARGIN = 16;

// the samples under a highpass at 30 Hz, a new array
export function withoutRumble(samples: Float32Array, sampleRate: number): Float32Array {
  return Float32Array.from(runBiquad(samples, biquadOf('highpass', RUMBLE_HZ, Math.SQRT1_2, sampleRate)));
}

// the samples with each click bridged by a straight line, a new array
export function withoutClicks(samples: Float32Array, sampleRate: number): Float32Array {
  const cleaned = samples.slice();
  const detector = highOf(samples, sampleRate);
  for (const [first, last] of clicksIn(detector, sampleRate)) {
    bridge(cleaned, Math.max(0, first - MARGIN), Math.min(samples.length - 1, last + MARGIN));
  }
  return cleaned;
}

// the samples above CLICK_HZ, 24 dB an octave: two Butterworth highpasses
function highOf(samples: Float32Array, sampleRate: number): Float64Array {
  const highpass = biquadOf('highpass', CLICK_HZ, Math.SQRT1_2, sampleRate);
  const once = runBiquad(samples, highpass);
  return runBiquad(once, highpass, once);
}

// the runs of flagged samples no longer than a click, and not just after a sound
function clicksIn(detector: Float64Array, sampleRate: number): [number, number][] {
  const longest = Math.round(LONGEST_SECONDS * sampleRate);
  const afterSound = Math.round(AFTER_SOUND_SECONDS * sampleRate);
  let soundEnd = -Infinity;
  const clicks: [number, number][] = [];
  for (const [first, last] of runsIn(detector, sampleRate)) {
    if (last - first > longest) {
      soundEnd = last;
    } else if (first - soundEnd > afterSound) {
      clicks.push([first, last]);
    }
  }
  return clicks;
}

// the runs of samples over the level around, each its first and last sample
function runsIn(detector: Float64Array, sampleRate: number): [number, number][] {
  const join = Math.round(JOIN_SECONDS * sampleRate);
  const levels = levelsAround(detector);
  const runs: [number, number][] = [];
  for (let n = 0; n < detector.length; n++) {
    if (!(Math.abs(detector[n]!) > OVER_LEVEL * Math.max(FLOOR, levels[Math.floor(n / BLOCK)]!))) {
      continue;
    }
    const run = runs.at(-1);
    if (run && n - run[1] <= join) {
      run[1] = n;
    } else {
      runs.push([n, n]);
    }
  }
  return runs;
}

// each block's level: the median of the rms of the blocks around it
function levelsAround(detector: Float64Array): Float64Array {
  const blocks = Math.ceil(detector.length / BLOCK);
  const rms = Float64Array.from({ length: blocks }, (_, block) => {
    const part = detector.subarray(block * BLOCK, (block + 1) * BLOCK);
    return Math.sqrt(part.reduce((sum, x) => sum + x * x, 0) / part.length);
  });
  return rms.map((_, block) => {
    const around = [...rms.subarray(Math.max(0, block - BLOCKS_AROUND), block + BLOCKS_AROUND + 1)];
    around.sort((a, b) => a - b);
    return around[Math.floor(around.length / 2)]!;
  });
}

// the samples from `first` to `last` on a straight line between the samples just outside them
function bridge(samples: Float32Array, first: number, last: number): void {
  const from = samples[Math.max(0, first - 1)]!;
  const to = samples[Math.min(samples.length - 1, last + 1)]!;
  const span = last - first + 2;
  for (let n = first; n <= last; n++) {
    samples[n] = from + ((to - from) * (n - first + 1)) / span;
  }
}
