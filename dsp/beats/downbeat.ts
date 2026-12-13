// ---------- dsp/beats/downbeat: which beat of the bar is the one ----------
// In funk and most dance music the kick and the bass land hardest on the one,
// so the phase of the bar whose beats carry the most low band is taken as the one.
import type { OnsetEnvelope } from '../onsets/index.ts';

// a beat's onset may land a few frames off it: about ±12 ms at a hop of 2.9 ms
const REACH = 4;

// the index, from 0 to beatsPerBar - 1, of the first beat that is a one; 0 without beats
export function downbeatOf(beats: readonly number[], low: OnsetEnvelope, beatsPerBar = 4): number {
  const sums = new Float64Array(beatsPerBar);
  const counts = new Float64Array(beatsPerBar);
  beats.forEach((at, i) => {
    sums[i % beatsPerBar] = sums[i % beatsPerBar]! + lowAt(low, at);
    counts[i % beatsPerBar] = counts[i % beatsPerBar]! + 1;
  });
  let one = 0;
  for (let phase = 1; phase < beatsPerBar; phase++) {
    if (sums[phase]! / counts[phase]! > sums[one]! / counts[one]!) {
      one = phase;
    }
  }
  return one;
}

// the envelope's highest value within REACH frames of a time
function lowAt(low: OnsetEnvelope, at: number): number {
  const center = Math.round((at - low.startSeconds) / low.hopSeconds);
  let highest = 0;
  for (let frame = Math.max(0, center - REACH); frame <= Math.min(low.values.length - 1, center + REACH); frame++) {
    highest = Math.max(highest, low.values[frame]!);
  }
  return highest;
}
