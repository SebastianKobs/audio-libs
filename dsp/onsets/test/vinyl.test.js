// The vinyl filters' unit tests (dsp/onsets/): rumble under the bands and clicks from the surface, taken out
// before onsets are read. Pure: samples in, samples out, compared with the signal before its faults were added.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { withoutClicks, withoutRumble } from '../index.ts';

const RATE = 44100;

// a fixed noise in [-1, 1): the Park-Miller generator, enough for a hi-hat
function noiseOf(seed) {
  let state = seed;
  return () => {
    state = (state * 48271) % 2147483647;
    return (2 * state) / 2147483647 - 1;
  };
}
const rmsOf = (samples) => Math.sqrt(samples.reduce((sum, x) => sum + x * x, 0) / samples.length);
const sineOf = (seconds, hz, level) =>
  Float32Array.from({ length: seconds * RATE }, (_, n) => level * Math.sin((2 * Math.PI * hz * n) / RATE));
// music the clicks are put on: a bass line's sine, a chord's, and a kick, a snare and a hi-hat every half second
function musicOf(seconds) {
  const noise = noiseOf(11);
  const music = Float32Array.from(
    { length: seconds * RATE },
    (_, n) => 0.2 * Math.sin((2 * Math.PI * 110 * n) / RATE) + 0.1 * Math.sin((2 * Math.PI * 660 * n) / RATE),
  );
  for (let at = 0.25; at < seconds - 0.3; at += 0.5) {
    const start = Math.round(at * RATE);
    for (let n = 0; n < 0.2 * RATE; n++) {
      const kick = 0.5 * Math.sin((2 * Math.PI * 55 * n) / RATE) * Math.exp(-n / (0.06 * RATE));
      const hat = 0.25 * noise() * Math.exp(-n / (0.012 * RATE));
      const snare = 0.3 * noise() * Math.exp(-n / (0.04 * RATE));
      music[start + n] += kick + hat + (Math.round(at * 2) % 2 === 1 ? snare : 0);
    }
  }
  return music;
}
// a click: a spike and its ring, `samples` long
function addClick(samples, at, level, length) {
  const start = Math.round(at * RATE);
  for (let n = 0; n < length; n++) {
    samples[start + n] += level * (n % 2 === 0 ? 1 : -0.7) * Math.exp(-n / (length / 3));
  }
}

test('rumble at 10 Hz comes out 19 dB down, a 1 kHz tone within 0.1 dB', () => {
  const rumble = withoutRumble(sineOf(3, 10, 0.5), RATE).subarray(RATE);
  const tone = withoutRumble(sineOf(3, 1000, 0.5), RATE).subarray(RATE);
  assert.ok(rmsOf(rumble) < 0.5 * Math.SQRT1_2 * 10 ** (-18.5 / 20), `rumble at rms ${rmsOf(rumble)}`);
  assert.ok(Math.abs(20 * Math.log10(rmsOf(tone) / (0.5 * Math.SQRT1_2))) < 0.1, `tone at rms ${rmsOf(tone)}`);
});

test("clicks of 1 to 60 samples, louder than the music: no peak over the music's own, nothing else changed", () => {
  const music = musicOf(4);
  const played = music.slice();
  const clicks = [
    [0.41, 0.9, 1],
    [0.93, 0.6, 8],
    [1.37, 0.8, 30],
    [2.11, 0.5, 60],
    [2.6, 0.7, 3],
    [3.33, 0.9, 12],
  ];
  for (const [at, level, length] of clicks) {
    addClick(played, at, level, length);
  }
  const cleaned = withoutClicks(played, RATE);
  const reach = Math.round(0.005 * RATE);
  const peakOf = (samples, from) => Math.max(...samples.subarray(from, from + 2 * reach).map(Math.abs));
  for (const [at] of clicks) {
    const from = Math.round(at * RATE) - reach;
    assert.ok(peakOf(cleaned, from) <= peakOf(music, from) + 0.02, `the click at ${at} s`);
  }
  const nearClick = (n) => clicks.some(([at]) => Math.abs(n - at * RATE) <= reach);
  const changed = [...cleaned.keys()].filter((n) => !nearClick(n) && cleaned[n] !== played[n]);
  assert.deepEqual(changed, []);
});

test('music with no clicks, kick, snare and hi-hat: every sample left as it was', () => {
  const music = musicOf(4);
  assert.deepEqual(withoutClicks(music, RATE), music);
});

test('a burst over 2 ms long is a sound, not a click: left as it was', () => {
  const played = musicOf(2);
  const noise = noiseOf(5);
  for (let n = 0; n < 0.005 * RATE; n++) {
    played[Math.round(0.6 * RATE) + n] += 0.9 * noise();
  }
  assert.deepEqual(withoutClicks(played, RATE), played);
});

test('silence stays silence, and the input is never changed', () => {
  const silence = new Float32Array(RATE);
  assert.deepEqual(withoutClicks(silence, RATE), silence);
  const played = musicOf(1);
  addClick(played, 0.4, 0.9, 4);
  const before = played.slice();
  withoutClicks(played, RATE);
  withoutRumble(played, RATE);
  assert.deepEqual(played, before);
});
