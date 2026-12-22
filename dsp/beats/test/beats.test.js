// The beat tracker's unit tests (dsp/beats/): the tempo, the beats and the one, read from onset envelopes.
// Pure: an envelope written here, a pulse at each time a test chooses, in; beat times out.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { downbeatOf, tempoOf, trackBeats } from '../index.ts';

const HOP = 128 / 44100;
const START = 512 / 44100;

// an envelope with a pulse of `height` at each time, 3 frames wide, as onsets of a hit look
function envelopeOf(seconds, pulses) {
  const values = new Float64Array(Math.round(seconds / HOP));
  for (const [at, height] of pulses) {
    const frame = Math.round((at - START) / HOP);
    for (const [offset, share] of [
      [-1, 0.5],
      [0, 1],
      [1, 0.5],
    ]) {
      if (frame + offset >= 0 && frame + offset < values.length) {
        values[frame + offset] += share * height;
      }
    }
  }
  return { values, hopSeconds: HOP, startSeconds: START };
}
// beats from a tempo curve: `bpmAt(t)` read at each beat, the next beat a period after
function beatTimes(seconds, bpmAt, from = 0.5) {
  const times = [];
  for (let at = from; at < seconds - 0.5; at += 60 / bpmAt(at)) {
    times.push(at);
  }
  return times;
}
// a jitter that looks random but is fixed: the golden angle keeps it from repeating
const jitter = (i, within) => within * Math.sin(i * 2.399963);
// for each true beat, the tracked beat nearest it, and how far apart they are
function misses(tracked, truth, within) {
  return truth.filter((at) => !tracked.some((beat) => Math.abs(beat - at) <= within));
}

test('the tempo of pulses at 100 bpm: 100 within 1', () => {
  const envelope = envelopeOf(
    60,
    beatTimes(60, () => 100).map((at) => [at, 1]),
  );
  const bpm = tempoOf(envelope);
  assert.ok(Math.abs(bpm - 100) <= 1, `${bpm} bpm`);
});

test("the tempo of beats with 8ths between at half their height: the beats', not the 8ths'", () => {
  const beats = beatTimes(60, () => 80);
  const pulses = beats.flatMap((at) => [
    [at, 1],
    [at + 30 / 80, 0.5],
  ]);
  const bpm = tempoOf(envelopeOf(60, pulses));
  assert.ok(Math.abs(bpm - 80) <= 1, `${bpm} bpm`);
});

// a pattern that repeats every half bar and hardly from beat to beat: hits on the 16ths 0, 3, 8 and 11
function halfBarPattern(seconds, bpm) {
  const pulses = [];
  const sixteenth = 15 / bpm;
  for (let bar = 0.5; bar < seconds - 3; bar += 16 * sixteenth) {
    for (const [place, height] of [
      [0, 1],
      [3, 0.9],
      [8, 1],
      [11, 0.9],
    ]) {
      pulses.push([bar + place * sixteenth, height]);
    }
  }
  return pulses;
}

test('a pattern that repeats by the half bar, not by the beat: the beat its bars hold, 99 bpm', () => {
  const bpm = tempoOf(envelopeOf(90, halfBarPattern(90, 99)));
  assert.ok(Math.abs(bpm - 99) <= 1, `${bpm} bpm`);
});

test('beats of a pattern that repeats by the half bar: steady, none off the period by over 3%', () => {
  const beats = trackBeats(envelopeOf(90, halfBarPattern(90, 99)));
  const gaps = beats.slice(1).map((beat, i) => beat - beats[i]);
  assert.ok(gaps.length > 130, `${gaps.length} gaps`);
  assert.deepEqual(
    gaps.filter((gap) => Math.abs((gap * 99) / 60 - 1) > 0.03),
    [],
  );
});

test('a passage whose hits repeat off the beat, its bars the same: the beats hold their period', () => {
  const extra = [];
  for (let bar = 0.5 + (240 / 99) * 12; bar < 50; bar += 240 / 99) {
    for (const place of [0, 4.6, 9.2, 13.8]) {
      extra.push([bar + (place * 15) / 99, 0.9]);
    }
  }
  const beats = trackBeats(envelopeOf(90, [...halfBarPattern(90, 99), ...extra]));
  const gaps = beats.slice(1).map((beat, i) => beat - beats[i]);
  assert.deepEqual(
    gaps.filter((gap) => Math.abs((gap * 99) / 60 - 1) > 0.1),
    [],
  );
});

test('beats at a steady 100 bpm: one a pulse, each within 10 ms', () => {
  const truth = beatTimes(60, () => 100);
  const tracked = trackBeats(
    envelopeOf(
      60,
      truth.map((at) => [at, 1]),
    ),
  );
  assert.equal(tracked.length, truth.length);
  assert.deepEqual(misses(tracked, truth, 0.01), []);
});

test('a band that drifts from 88 to 100 bpm over 90 s, each beat ±15 ms off: every beat found within 35 ms', () => {
  const truth = beatTimes(90, (at) => 88 + (12 * at) / 90);
  const played = truth.map((at, i) => [at + jitter(i, 0.015), 1]);
  const tracked = trackBeats(envelopeOf(90, played));
  assert.deepEqual(misses(tracked, truth, 0.035), []);
  assert.equal(tracked.length, truth.length);
});

test('a loud push a 16th before every third beat: the beats stay on the beats', () => {
  const truth = beatTimes(60, () => 96);
  const pushes = truth.filter((_, i) => i % 3 === 2).map((at) => [at - 15 / 96, 1.5]);
  const tracked = trackBeats(envelopeOf(60, [...truth.map((at) => [at, 1]), ...pushes]));
  assert.deepEqual(misses(tracked, truth, 0.01), []);
  assert.equal(tracked.length, truth.length);
});

test('a stretch with no clear pulse, another pattern at 116 bpm barely stronger: the beats hold 100 bpm', () => {
  const truth = beatTimes(75, () => 100);
  const other = beatTimes(75, () => 116, 60.2).map((at) => [at, 1]);
  const tracked = trackBeats(envelopeOf(75, [...truth.map((at) => [at, 1]), ...other]));
  assert.deepEqual(misses(tracked, truth, 0.01), []);
});

test('an envelope of zeros: no beats, and a tempo of NaN', () => {
  const silence = envelopeOf(20, []);
  assert.deepEqual(trackBeats(silence), []);
  assert.ok(Number.isNaN(tempoOf(silence)));
});

test('the one: the phase of the bar whose beats carry the most low band', () => {
  const beats = beatTimes(30, () => 100);
  const kicks = beats.map((at, i) => [at, (i - 2) % 4 === 0 ? 1 : 0.3]);
  assert.equal(downbeatOf(beats, envelopeOf(30, kicks)), 2);
});

test('a snare with more low band than the kick, on 2 and 4: the one is the kick, not the snare', () => {
  const beats = beatTimes(30, () => 100);
  const lows = beats.map((at, i) => [at, [0.7, 0.8, 0.5, 1][i % 4]]);
  const snares = beats.map((at, i) => [at, i % 2 === 1 ? 1 : 0.2]);
  assert.equal(downbeatOf(beats, envelopeOf(30, lows)), 3);
  assert.equal(downbeatOf(beats, envelopeOf(30, lows), 4, { snare: envelopeOf(30, snares) }), 0);
});

test('hits as loud on every beat are no backbeat: the most low band stays the one', () => {
  const beats = beatTimes(30, () => 100);
  const lows = beats.map((at, i) => [at, [0.7, 0.8, 0.5, 1][i % 4]]);
  const even = beats.map((at, i) => [at, i % 2 === 1 ? 1 : 0.8]);
  assert.equal(downbeatOf(beats, envelopeOf(30, lows), 4, { snare: envelopeOf(30, even) }), 3);
});

test('a kick that lands in two hits 15 ms apart outweighs one a little higher', () => {
  const beats = beatTimes(30, () => 100);
  const lows = beats.flatMap((at, i) => {
    if (i % 4 === 2) {
      return [
        [at - 0.0075, 0.9],
        [at + 0.0075, 0.9],
      ];
    }
    return [[at, i % 4 === 0 ? 1 : 0.2]];
  });
  assert.equal(downbeatOf(beats, envelopeOf(30, lows)), 2);
});

test('beside a backbeat, the one is the beat with the loudest bass, not the one where it rises the most', () => {
  const beats = beatTimes(30, () => 100);
  const low = envelopeOf(
    30,
    beats.map((at, i) => [at, [0.7, 0.2, 1, 0.2][i % 4]]),
  );
  const snare = envelopeOf(
    30,
    beats.map((at, i) => [at, i % 2 === 1 ? 1 : 0.2]),
  );
  const even = envelopeOf(
    30,
    beats.map((at) => [at, 1]),
  );
  // in dB: the two and the four louder still, as a snare over a held bass
  const bassAt = (at) => [-20, -10, -27, -10][beats.indexOf(at) % 4];
  assert.equal(downbeatOf(beats, low, 4, { snare }), 2);
  assert.equal(downbeatOf(beats, low, 4, { snare, bassAt }), 0);
  assert.equal(downbeatOf(beats, low, 4, { snare: even, bassAt }), 2); // no backbeat: a held bass tells nothing
});

test('the one in a bar of 3: the phase whose beats carry the most low band', () => {
  const beats = beatTimes(30, () => 100);
  const kicks = beats.map((at, i) => [at, i % 3 === 1 ? 1 : 0.3]);
  assert.equal(downbeatOf(beats, envelopeOf(30, kicks), 3), 1);
});
