// The biquad kernel's unit tests (dsp/filters/): a second-order filter run over samples, into a new
// array or in place, its state kept in doubles. Fed short arrays whose output follows from the difference equation.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { biquadOf, runBiquad } from '../index.ts';
import { near } from '../../../base/util/test/near.js';

const PASS = { b0: 1, b1: 0, b2: 0, a1: 0, a2: 0 };
const RATE = 48000;
// a sine's gain in dB through a biquad, read after a second has let the filter settle
function gainAt(biquad, hz) {
  const sine = Float64Array.from({ length: 2 * RATE }, (_, n) => Math.sin((2 * Math.PI * hz * n) / RATE));
  const rmsOf = (samples) => Math.sqrt(samples.reduce((sum, x) => sum + x * x, 0) / samples.length);
  return 20 * Math.log10(rmsOf(runBiquad(sine, biquad).subarray(RATE)) / rmsOf(sine.subarray(RATE)));
}

test('coefficients that only pass the sample on give the input back, as doubles', () => {
  const input = Float32Array.of(0.5, -0.25, 1, 0);
  const output = runBiquad(input, PASS);
  assert.ok(output instanceof Float64Array);
  assert.deepEqual([...output], [...input]);
});

test('an impulse through y = x - 0.5·y[n-1] - 0.25·y[n-2] rings as the difference equation says', () => {
  const output = runBiquad(Float32Array.of(1, 0, 0, 0), { b0: 1, b1: 0, b2: 0, a1: 0.5, a2: 0.25 });
  const expected = [1, -0.5, 0, 0.125];
  expected.forEach((value, i) => near(output[i], value, `sample ${i}`));
});

test('the feedforward taps read the two samples before: y = x[n-1] + 2·x[n-2] on 1, 2, 3 gives 0, 1, 4', () => {
  const output = runBiquad(Float32Array.of(1, 2, 3), { b0: 0, b1: 1, b2: 2, a1: 0, a2: 0 });
  assert.deepEqual([...output], [0, 1, 4]);
});

test('into an array handed in, it fills that one and hands it back; the same array as the input filters in place', () => {
  const input = Float64Array.of(1, 0, 0, 0);
  const coefficients = { b0: 1, b1: 0.5, b2: 0.25, a1: 0.5, a2: 0.25 };
  const separate = runBiquad(input, coefficients);
  const inPlace = Float64Array.from(input);
  const handedBack = runBiquad(inPlace, coefficients, inPlace);
  assert.equal(handedBack, inPlace);
  assert.deepEqual([...inPlace], [...separate]);
  assert.deepEqual([...input], [1, 0, 0, 0]);
});

test('a Butterworth highpass at 30 Hz: -3 dB at 30, -19 dB a third of it, flat at 1 kHz', () => {
  const highpass = biquadOf('highpass', 30, Math.SQRT1_2, RATE);
  near(gainAt(highpass, 30), -3.01, '30 Hz', 0.05);
  near(gainAt(highpass, 10), -19.14, '10 Hz', 0.1);
  near(gainAt(highpass, 1000), 0, '1 kHz', 0.01);
});

test('a Butterworth lowpass at 6 kHz: -3 dB at 6, flat at 100 Hz, falling above', () => {
  const lowpass = biquadOf('lowpass', 6000, Math.SQRT1_2, RATE);
  near(gainAt(lowpass, 6000), -3.01, '6 kHz', 0.05);
  near(gainAt(lowpass, 100), 0, '100 Hz', 0.01);
  assert.ok(gainAt(lowpass, 18000) < -18);
});

test('a cutoff past 45% of the rate is held there: the bilinear transform runs away toward Nyquist', () => {
  assert.deepEqual(
    biquadOf('lowpass', 30000, Math.SQRT1_2, RATE),
    biquadOf('lowpass', 0.45 * RATE, Math.SQRT1_2, RATE),
  );
});
