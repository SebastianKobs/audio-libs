// The beats of a record (dsp/beats/ through dsp/onsets/): a played groove under crackle and rumble,
// its faults taken out, its onsets read, its beats tracked. Pure: samples written here in, beat times out.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bandOnsets, sumOf, withoutClicks, withoutRumble } from '../../onsets/index.ts';
import { trackBeats } from '../index.ts';

const RATE = 44100;
const SECONDS = 30;
const BPM = 96;
const BANDS = [
  [40, 200],
  [200, 2000],
  [2000, 8000],
];

// a fixed draw in [0, 1): the Park-Miller generator
function drawsOf(seed) {
  let state = seed;
  return () => {
    state = (state * 48271) % 2147483647;
    return state / 2147483647;
  };
}
// a groove at 96 bpm: a kick on each beat, a hi-hat on each 8th, a bass note held under it
function grooveOf(beats) {
  const draw = drawsOf(3);
  const groove = Float32Array.from({ length: SECONDS * RATE }, (_, n) => 0.1 * Math.sin((2 * Math.PI * 82 * n) / RATE));
  for (const at of beats) {
    for (const [offset, isKick] of [
      [0, true],
      [30 / BPM, false],
    ]) {
      const start = Math.round((at + offset) * RATE);
      for (let n = 0; n < 0.15 * RATE && start + n < groove.length; n++) {
        const hat = 0.12 * (2 * draw() - 1) * Math.exp(-n / (0.01 * RATE));
        const kick = isKick ? 0.5 * Math.sin((2 * Math.PI * 55 * n) / RATE) * Math.exp(-n / (0.05 * RATE)) : 0;
        groove[start + n] += hat + kick;
      }
    }
  }
  return groove;
}
// a worn record's faults: 6 clicks a second, louder than the music, and a turntable's rumble at 7 Hz
function worn(groove) {
  const draw = drawsOf(17);
  const record = groove.map((sample, n) => sample + 0.3 * Math.sin((2 * Math.PI * 7 * n) / RATE));
  for (let click = 0; click < 6 * SECONDS; click++) {
    const start = Math.floor(draw() * (record.length - 100));
    const level = 0.4 + 0.5 * draw();
    const length = 1 + Math.floor(40 * draw());
    for (let n = 0; n < length; n++) {
      record[start + n] += level * (n % 2 === 0 ? 1 : -0.7) * Math.exp(-n / (length / 3));
    }
  }
  return record;
}
const beatsOf = (samples) => trackBeats(sumOf(bandOnsets(samples, RATE, BANDS)));

test('a worn record: crackle and rumble taken out, every beat found within 15 ms', () => {
  const truth = Array.from({ length: Math.floor(((SECONDS - 1) * BPM) / 60) }, (_, i) => 0.5 + (60 * i) / BPM);
  const tracked = beatsOf(withoutClicks(withoutRumble(worn(grooveOf(truth)), RATE), RATE));
  const missed = truth.filter((at) => !tracked.some((beat) => Math.abs(beat - at) <= 0.015));
  assert.deepEqual(missed, []);
  assert.equal(tracked.length, truth.length);
});
