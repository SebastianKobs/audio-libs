// The onset envelopes' unit tests (dsp/onsets/): how strongly each band's spectrum rises, hop by hop.
// Pure: samples in, envelopes out, read at the times the signals written here put their hits.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bandOnsets, sumOf } from '../index.ts';
import { near } from '../../../base/util/test/near.js';

const RATE = 44100;
const BROAD = [40, 8000];
const LOW = [40, 200];
const HIGH = [2000, 8000];

// a decaying sine at `at` seconds: a kick low and long, a hi-hat high and short
function hit(samples, at, frequency, decay) {
  const start = Math.round(at * RATE);
  for (let n = 0; start + n < samples.length && n < 6 * decay * RATE; n++) {
    samples[start + n] += Math.sin((2 * Math.PI * frequency * n) / RATE) * Math.exp(-n / (decay * RATE));
  }
}
function signal(seconds, hits) {
  const samples = new Float32Array(Math.round(seconds * RATE));
  for (const [at, frequency, decay] of hits) {
    hit(samples, at, frequency, decay);
  }
  return samples;
}
const timeOf = (envelope, frame) => envelope.startSeconds + frame * envelope.hopSeconds;
const frameOf = (envelope, at) => Math.round((at - envelope.startSeconds) / envelope.hopSeconds);
// the envelope's tallest value within ±`reach` seconds of `at`, and where it is
function peakNear(envelope, at, reach) {
  let best = frameOf(envelope, at - reach);
  for (let frame = best; frame <= frameOf(envelope, at + reach); frame++) {
    if (envelope.values[frame] > envelope.values[best]) {
      best = frame;
    }
  }
  return { at: timeOf(envelope, best), height: envelope.values[best] };
}
// the frames standing over `floor` and over both neighbors: the peaks a tracker sees
function peaksOf(envelope, floor) {
  const { values } = envelope;
  const peaks = [];
  for (let frame = 1; frame < values.length - 1; frame++) {
    if (values[frame] > floor && values[frame] > values[frame - 1] && values[frame] >= values[frame + 1]) {
      peaks.push(timeOf(envelope, frame));
    }
  }
  return peaks;
}
const rmsOf = (values) => Math.sqrt(values.reduce((sum, value) => sum + value * value, 0) / values.length);

test('clicks at uneven times: one peak each, within 10 ms of the click', () => {
  const times = [0.5, 1.13, 1.61, 2.4, 2.71, 3.5, 4.02, 4.9];
  const [envelope] = bandOnsets(
    signal(
      5.5,
      times.map((at) => [at, 3000, 0.004]),
    ),
    RATE,
    [BROAD],
  );
  const peaks = peaksOf(envelope, 2);
  assert.equal(peaks.length, times.length, `peaks at ${peaks.map((at) => at.toFixed(3)).join(' ')}`);
  peaks.forEach((at, i) => assert.ok(Math.abs(at - times[i]) <= 0.01, `click at ${times[i]}, peak at ${at}`));
});

test('each band hears its own hit: a kick in the low band, a hi-hat in the high, each 5 times the other', () => {
  const [low, high] = bandOnsets(
    signal(3, [
      [1, 60, 0.08],
      [2, 6000, 0.01],
    ]),
    RATE,
    [LOW, HIGH],
  );
  assert.ok(peakNear(low, 1, 0.03).height > 5 * peakNear(low, 2, 0.03).height, 'the low band');
  assert.ok(peakNear(high, 2, 0.03).height > 5 * peakNear(high, 1, 0.03).height, 'the high band');
});

test('an envelope comes at an rms of 1, so bands of any loudness weigh alike', () => {
  const quiet = signal(3, [
    [0.5, 3000, 0.004],
    [1.7, 3000, 0.004],
  ]).map((sample) => sample / 100);
  const [envelope] = bandOnsets(quiet, RATE, [BROAD]);
  near(rmsOf(envelope.values), 1, 'rms', 1e-9);
});

test('an envelope is never below 0', () => {
  const [envelope] = bandOnsets(
    signal(3, [
      [0.5, 3000, 0.004],
      [1.7, 60, 0.08],
    ]),
    RATE,
    [BROAD],
  );
  assert.ok(envelope.values.every((value) => value >= 0));
});

test('silence: an envelope of zeros, no NaN', () => {
  const [envelope] = bandOnsets(new Float32Array(RATE), RATE, [BROAD]);
  assert.ok(envelope.values.length > 0);
  assert.ok(envelope.values.every((value) => value === 0));
});

test('a steady tone: its start is an onset, the second after it holds none over a tenth of that', () => {
  const samples = new Float32Array(4 * RATE);
  for (let n = RATE; n < samples.length; n++) {
    samples[n] = 0.5 * Math.sin((2 * Math.PI * 440 * n) / RATE);
  }
  const [envelope] = bandOnsets(samples, RATE, [BROAD]);
  const onset = peakNear(envelope, 1, 0.03).height;
  const after = envelope.values.slice(frameOf(envelope, 1.2), frameOf(envelope, 2.2));
  assert.ok(Math.max(...after) < 0.1 * onset, `${Math.max(...after)} after an onset of ${onset}`);
});

test('the hops: a frame every 128 samples, the first at half a 1024-sample window', () => {
  const [envelope] = bandOnsets(new Float32Array(RATE), RATE, [BROAD]);
  near(envelope.hopSeconds, 128 / RATE, 'hop');
  near(envelope.startSeconds, 512 / RATE, 'start');
});

test('progress: shares from 0 to 1, rising, several a second of work, and the envelope the same', () => {
  const samples = signal(12, [[1, 3000, 0.004]]);
  const shares = [];
  const [reported] = bandOnsets(samples, RATE, [BROAD], { onProgress: (share) => shares.push(share) });
  const [silent] = bandOnsets(samples, RATE, [BROAD]);
  assert.equal(shares[0], 0);
  assert.equal(shares.at(-1), 1);
  assert.ok(shares.length > 5, `${shares.length} reports in 12 s of sound`);
  assert.ok(
    shares.every((share, i) => i === 0 || share > shares[i - 1]),
    shares.join(' '),
  );
  assert.deepEqual(reported, silent);
});

test('progress: a signal shorter than the window is done at once', () => {
  const shares = [];
  bandOnsets(new Float32Array(100), RATE, [BROAD], { onProgress: (share) => shares.push(share) });
  assert.deepEqual(shares, [1]);
});

test("the sum of envelopes: its rms 1, its frames and times the bands'", () => {
  const [low, high] = bandOnsets(
    signal(3, [
      [1, 60, 0.08],
      [2, 6000, 0.01],
    ]),
    RATE,
    [LOW, HIGH],
  );
  const sum = sumOf([low, high]);
  near(rmsOf(sum.values), 1, 'rms', 1e-9);
  assert.equal(sum.values.length, low.values.length);
  assert.equal(sum.hopSeconds, low.hopSeconds);
  assert.equal(sum.startSeconds, low.startSeconds);
  assert.ok(peakNear(sum, 1, 0.03).height > 1 && peakNear(sum, 2, 0.03).height > 1, 'both hits');
});
