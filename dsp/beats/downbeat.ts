// ---------- dsp/beats/downbeat: which beat of the bar is the one ----------
// In funk and most dance music the kick and the bass land hardest on the one,
// so the phase of the bar whose beats carry the most low band is taken as the one.
// A snare can carry more low band than the kick: where a backbeat is clear, its beats,
// the two and the four, are never the one.
import type { OnsetEnvelope } from '../onsets/index.ts';

// an attack's low band is spread over a few frames each side: about ±23 ms at a hop of 2.9 ms.
// Its mean tells a kick with a bass note from a single spike
const REACH = 8;
// every second beat this much stronger than those between is a backbeat
const CLEAR_BACKBEAT = 1.5;

// the index, from 0 to beatsPerBar - 1, of the first beat that is a one; 0 without beats.
// `snare`: the band where the snare is loud; only a bar of 4 has a backbeat to read
export function downbeatOf(
  beats: readonly number[],
  low: OnsetEnvelope,
  beatsPerBar = 4,
  snare?: OnsetEnvelope,
): number {
  const lows = strengthByPhase(beats, low, beatsPerBar);
  const isSnare = backbeatOf(snare && beatsPerBar === 4 ? strengthByPhase(beats, snare, beatsPerBar) : undefined);
  let one: number | undefined;
  for (let phase = 0; phase < beatsPerBar; phase++) {
    if (!isSnare(phase) && (one === undefined || lows[phase]! > lows[one]!)) {
      one = phase;
    }
  }
  return one ?? 0;
}

// whether a phase holds the snare: every second one, where those stand clearly over the others
function backbeatOf(snares: Float64Array | undefined): (phase: number) => boolean {
  if (snares === undefined) {
    return () => false;
  }
  const even = snares[0]! + snares[2]!;
  const odd = snares[1]! + snares[3]!;
  if (odd > CLEAR_BACKBEAT * even) {
    return (phase) => phase % 2 === 1;
  }
  if (even > CLEAR_BACKBEAT * odd) {
    return (phase) => phase % 2 === 0;
  }
  return () => false;
}

// each phase of the bar: the mean strength at its beats
function strengthByPhase(beats: readonly number[], envelope: OnsetEnvelope, beatsPerBar: number): Float64Array {
  const sums = new Float64Array(beatsPerBar);
  const counts = new Float64Array(beatsPerBar);
  beats.forEach((at, i) => {
    sums[i % beatsPerBar] = sums[i % beatsPerBar]! + strengthAt(envelope, at);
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
