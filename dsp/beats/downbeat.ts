// ---------- dsp/beats/downbeat: which beat of the bar is the one ----------
// In funk and most dance music the kick and the bass land hardest on the one,
// so the phase of the bar whose beats carry the most low band is taken as the one.
// A snare can carry more low band than the kick: where a backbeat is clear, its beats,
// the two and the four, are never the one. The one or the three is then told by how loud the bass is:
// on the one it often comes out of a bass that sounds already, so its onset there is weak.
import type { OnsetEnvelope } from '../onsets/index.ts';

export type DownbeatHints = {
  // the band where the snare is loud; only a bar of 4 has a backbeat to read
  snare?: OnsetEnvelope;
  // the bass's level in dB at a beat's time; read beside a clear backbeat only
  bassAt?: (at: number) => number;
};

// an attack's low band is spread over a few frames each side: about ±23 ms at a hop of 2.9 ms.
// Its mean tells a kick with a bass note from a single spike
const REACH = 8;
// every second beat this much stronger than those between is a backbeat
const CLEAR_BACKBEAT = 1.5;

// the index, from 0 to beatsPerBar - 1, of the first beat that is a one; 0 without beats.
export function downbeatOf(
  beats: readonly number[],
  low: OnsetEnvelope,
  beatsPerBar = 4,
  { snare, bassAt }: DownbeatHints = {},
): number {
  const onsets = meanByPhase(beats, beatsPerBar, (at) => strengthAt(low, at));
  const kicks = snare && beatsPerBar === 4 ? kicksBeside(beats, snare) : undefined;
  if (kicks === undefined) {
    return strongestOf(onsets, onsets.keys());
  }
  const bass = bassAt ? meanByPhase(beats, beatsPerBar, (at) => 10 ** (bassAt(at) / 10)) : onsets;
  return strongestOf(bass, kicks);
}

// each phase of the bar: the mean of what is read at its beats
function meanByPhase(beats: readonly number[], beatsPerBar: number, read: (at: number) => number): Float64Array {
  const sums = new Float64Array(beatsPerBar);
  const counts = new Float64Array(beatsPerBar);
  beats.forEach((at, i) => {
    sums[i % beatsPerBar] = sums[i % beatsPerBar]! + read(at);
    counts[i % beatsPerBar] = counts[i % beatsPerBar]! + 1;
  });
  return sums.map((sum, phase) => sum / Math.max(1, counts[phase]!));
}

// the envelope's mean within REACH frames of a time
function strengthAt(envelope: OnsetEnvelope, at: number): number {
  const center = Math.round((at - envelope.startSeconds) / envelope.hopSeconds);
  const near = envelope.values.subarray(Math.max(0, center - REACH), Math.max(0, center + REACH + 1));
  return near.reduce((sum, value) => sum + value, 0) / Math.max(1, near.length);
}

// the two phases of a bar of 4 between the snares: undefined where neither pair stands clearly over the other
function kicksBeside(beats: readonly number[], snare: OnsetEnvelope): number[] | undefined {
  const snares = meanByPhase(beats, 4, (at) => strengthAt(snare, at));
  const even = snares[0]! + snares[2]!;
  const odd = snares[1]! + snares[3]!;
  if (odd > CLEAR_BACKBEAT * even) {
    return [0, 2];
  }
  return even > CLEAR_BACKBEAT * odd ? [1, 3] : undefined;
}

// the phase with the highest value; the first of equals
function strongestOf(values: Float64Array, phases: Iterable<number>): number {
  return [...phases].reduce((best, phase) => (values[phase]! > values[best]! ? phase : best));
}
